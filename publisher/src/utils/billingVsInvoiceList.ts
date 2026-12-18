/**
 * billingVsInvoiceList.ts  (tools — NOT in the CI matrix)
 *
 * Cross-view consistency check: compares the Thieme Billing Report (Excel export) against the
 * new Invoice List for the SAME invoices, and flags any field that disagrees between the two
 * sources. Answers Romy's "is the same information showing for the same article status?" and
 * would have caught DND-647 (payment method present in the billing report, missing on the list).
 *
 * Join key: billing "Invoice Number" (old ChronosHub id) ↔ invoice-list `invoiceId` — the universal
 * id both sides share. (NOT "Invoice Ref"/`invoiceReference`, the Thieme sequential number, which is
 * sparse — only assigned to some invoices — and would drop most rows, including credit-card ones.)
 * Compared fields: Payment Method ↔ paymentName, Payment Status ↔ statusLabel, Invoice Total ↔ invoicePrice.
 *
 * NB: this compares the invoice-list DATA (API). The card-vs-API layer (does the UI render what
 * the API returns) is covered separately by @IL-070. Together they give billing ↔ card coverage.
 */
import * as fs from 'fs'
import * as path from 'path'
import * as XLSX from 'xlsx'
import type { Page } from '@playwright/test'
import { Logger } from './logger'
import { envConfig } from '../config/environment.config'

export interface BillingInvoiceRow {
  orderNumber: string
  manuscriptId: string
  invoiceRef: string
  invoiceNumber: string
  paymentMethod: string
  paymentStatus: string
  invoiceTotal: number
}

export interface InvoiceListItem {
  invoiceId: string
  invoiceReference: string
  orderNo: string
  manuscriptId: string
  paymentName: string
  statusLabel: string
  invoicePrice: number
}

export interface Discrepancy {
  invoiceNumber: string
  invoiceRef: string
  orderNumber: string
  manuscriptId: string
  status: string // invoice-list statusLabel — helps triage (e.g. Payment pending vs completed)
  field: 'Payment Method' | 'Payment Status' | 'Invoice Total'
  billing: string
  invoiceList: string
}

export interface ReconResult {
  billingInvoiceCount: number
  invoiceListCount: number
  matched: number
  discrepancies: Discrepancy[]
  missingFromInvoiceList: BillingInvoiceRow[]
}

/**
 * Read the billing sheet, keeping real invoices with a payment type — i.e. rows that carry an
 * Invoice Number and a payment method other than "No Payment Due" (zero-value orders). These are
 * the rows where a payment-type mismatch is meaningful (DND-647/648).
 */
export function loadBillingInvoiceRows(reportPath: string, sheet = 'billing'): BillingInvoiceRow[] {
  const wb = XLSX.read(fs.readFileSync(reportPath))
  const raw = XLSX.utils.sheet_to_json(wb.Sheets[sheet], { defval: null }) as Record<string, unknown>[]
  const s = (v: unknown) => (v == null ? '' : String(v).trim())
  return raw
    .map((r) => ({
      orderNumber: s(r['Order Number']),
      manuscriptId: s(r['Manuscript Id']),
      invoiceRef: s(r['Invoice Ref']),
      invoiceNumber: s(r['Invoice Number']),
      paymentMethod: s(r['Payment Method']),
      paymentStatus: s(r['Payment Status']),
      invoiceTotal: Number(r['Invoice Total'] ?? NaN),
    }))
    .filter((r) => r.invoiceNumber !== '' && r.paymentMethod !== '' && norm(r.paymentMethod) !== 'no payment due')
}

/** Fetch every invoice from the new Invoice List by replaying its `invoicemanagement` POST. */
export async function fetchAllInvoiceListItems(page: Page): Promise<InvoiceListItem[]> {
  const origin = new URL(envConfig.getConfig().baseUrl).origin
  let captured: { url: string; headers: Record<string, string>; postData: string | null } | null = null
  const onReq = (req: import('@playwright/test').Request) => {
    if (!captured && req.url().toLowerCase().includes('invoicemanagement') && req.method() === 'POST') {
      captured = { url: req.url(), headers: req.headers(), postData: req.postData() }
    }
  }
  page.on('request', onReq)
  await page.goto(`${origin}/app/invoice-list`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.locator("div[class='invoice-list__list']").waitFor({ state: 'visible', timeout: 60000 }).catch(() => {})
  await page.waitForTimeout(3000)
  page.off('request', onReq)
  if (!captured) throw new Error('billingVsInvoiceList: could not capture the invoicemanagement request')
  const cap = captured as { url: string; headers: Record<string, string>; postData: string | null }

  let basePayload: Record<string, unknown> = {}
  try { basePayload = JSON.parse(cap.postData || '{}') } catch { /* keep {} */ }
  const headers = { ...cap.headers }
  delete headers['content-length']

  const byId = new Map<string, InvoiceListItem>()
  const ROWS = 100
  for (let offset = 0; ;) {
    const payload = { ...basePayload, rows: ROWS, offset, status: null, searchQuery: '', tags: [] }
    const resp = await page.request.post(cap.url, { headers, data: payload, timeout: 60000 })
    if (resp.status() !== 200) { Logger.warn(`invoicemanagement offset ${offset} → HTTP ${resp.status()}`); break }
    const batch: Record<string, unknown>[] = JSON.parse(await resp.text()).invoices ?? []
    for (const inv of batch) {
      const id = String(inv.invoiceId ?? '').trim()
      byId.set(id, {
        invoiceId: id,
        invoiceReference: String(inv.invoiceReference ?? '').trim(),
        orderNo: String(inv.orderNo ?? '').trim(),
        manuscriptId: String(inv.publisherReferenceId ?? '').trim(),
        paymentName: inv.paymentName == null ? '' : String(inv.paymentName).trim(),
        statusLabel: String(inv.statusLabel ?? '').trim(),
        invoicePrice: Number(inv.invoicePrice ?? NaN),
      })
    }
    if (batch.length < ROWS) break
    offset += batch.length
  }
  return [...byId.values()]
}

const norm = (v: string) => v.toLowerCase().replace(/\s+/g, ' ').trim()
const money = (n: number) => (Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN)

// Billing status wording that means the same as an invoice-list status (not a real mismatch).
// The billing report uses "Paid"; the invoice-list calls the same state "Payment completed".
const STATUS_EQUIVALENT: Record<string, string> = { paid: 'payment completed' }
const statusesAgree = (billing: string, list: string) =>
  norm(billing) === norm(list) || STATUS_EQUIVALENT[norm(billing)] === norm(list)

export function reconcile(billingRows: BillingInvoiceRow[], items: InvoiceListItem[]): ReconResult {
  const byId = new Map<string, InvoiceListItem>()
  for (const it of items) if (it.invoiceId) byId.set(it.invoiceId, it)

  const discrepancies: Discrepancy[] = []
  const missing: BillingInvoiceRow[] = []
  let matched = 0

  for (const b of billingRows) {
    const it = byId.get(b.invoiceNumber)
    if (!it) { missing.push(b); continue }
    matched++
    const add = (field: Discrepancy['field'], billing: string, invoiceList: string) =>
      discrepancies.push({ invoiceNumber: b.invoiceNumber, invoiceRef: b.invoiceRef, orderNumber: b.orderNumber, manuscriptId: b.manuscriptId, status: it.statusLabel, field, billing, invoiceList })

    if (norm(b.paymentMethod) !== norm(it.paymentName)) add('Payment Method', b.paymentMethod || '(blank)', it.paymentName || '(blank)')
    if (!statusesAgree(b.paymentStatus, it.statusLabel)) add('Payment Status', b.paymentStatus || '(blank)', it.statusLabel || '(blank)')
    if (money(b.invoiceTotal) !== money(it.invoicePrice)) add('Invoice Total', String(b.invoiceTotal), String(it.invoicePrice))
  }

  return { billingInvoiceCount: billingRows.length, invoiceListCount: items.length, matched, discrepancies, missingFromInvoiceList: missing }
}

export function writeReport(outDir: string, result: ReconResult): string {
  fs.mkdirSync(outDir, { recursive: true })
  const wb = XLSX.utils.book_new()

  const summary = [
    ['Billing invoices (real, with payment type)', result.billingInvoiceCount],
    ['Invoice-list invoices', result.invoiceListCount],
    ['Matched on Invoice Number', result.matched],
    ['Discrepancies', result.discrepancies.length],
    ['In billing but not invoice-list', result.missingFromInvoiceList.length],
  ]
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Metric', 'Value'], ...summary]), 'Summary')

  const disc = result.discrepancies.map((d) => ({
    'Invoice Number': d.invoiceNumber, 'Invoice Ref': d.invoiceRef, 'Order Number': d.orderNumber,
    'Manuscript Id': d.manuscriptId, 'List Status': d.status, Field: d.field,
    'Billing Report': d.billing, 'Invoice List': d.invoiceList,
  }))
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(disc.length ? disc : [{ 'Invoice Ref': '(none)' }]), 'Discrepancies')

  const miss = result.missingFromInvoiceList.map((b) => ({
    'Invoice Number': b.invoiceNumber, 'Invoice Ref': b.invoiceRef, 'Order Number': b.orderNumber,
    'Manuscript Id': b.manuscriptId, 'Payment Method': b.paymentMethod, 'Payment Status': b.paymentStatus,
    'Invoice Total': b.invoiceTotal,
  }))
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(miss.length ? miss : [{ 'Invoice Ref': '(none)' }]), 'MissingFromInvoiceList')

  const out = path.join(outDir, 'billing-vs-invoicelist.xlsx')
  XLSX.writeFile(wb, out)
  return out
}
