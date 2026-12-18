/**
 * invoiceFormatAudit.ts  (tools — NOT in the CI matrix)
 *
 * Validates the RENDERED invoice PDFs on thieme prod against the two known layouts,
 * keyed off each invoice's date. Driven by the "Billing Report" xlsx the user exports.
 *
 * The billing report is BOTH the download-key source and the expected-value oracle:
 *   - `Order Number` == the PDF handler's `transactionid` (proven: order 35874 → invoice 47007).
 *   - `Invoice Date`, `Thieme Entity`, `Order Vat …`, currency/total columns = context.
 *
 * Download: same cookie-authed `PDFRequestHandler.ashx` family as the license PDFs —
 * a plain `page.request.get(url)` returns the bytes (served as an attachment on prod).
 *
 * ┌───────────────────────────── FORMAT RULE (single source of truth) ─────────────────────────────┐
 * │ The layout switch flips at NOON on 1 July 2026 (per dev Nikolaj Borup: the code changes          │
 * │ old→new at 12:00 on Jul 1). It is a DATETIME cutoff, not a date:                                 │
 * │   invoice created  < 2026-07-01 12:00  → OLD format = Format A (dual Georg Thieme + Thieme US     │
 * │                                          address, "Invoicing Company", VAT, German+US footer).    │
 * │   invoice created ≥ 2026-07-01 12:00   → NEW format = Format B (Thieme US only, no "Invoicing     │
 * │                                          Company", Sales Tax, US-only footer).                    │
 * │ Verified: all 14 Jul-1 invoices split cleanly at 12:00 (00:52–11:40 → A; 12:59–16:57 → B).       │
 * │ To adjust, change CUTOFF / expectedFormat() below — nothing else. The report's Invoice Date       │
 * │ serial carries the time; we compare on the full datetime.                                        │
 * └──────────────────────────────────────────────────────────────────────────────────────────────┘
 */

import type { Page } from '@playwright/test'
import * as fs from 'fs'
import * as path from 'path'
import { PDFParse } from 'pdf-parse'
import { readExcelFile, parseExcelDate, upsertExcelSheet, writeExcelFile } from './excelUtils'
import { dataFilesDir } from './paths'

/** Invoices created STRICTLY BEFORE this instant are Format A (old); at/after → Format B (new).
 *  Compared against the report's Invoice Date wall-clock (same frame the switch is defined in). */
const CUTOFF = '2026-07-01T12:00:00'

export type FormatCode = 'A' | 'B' | 'MIXED' | 'ERROR'

/** One invoice as read from the billing report. */
export interface BillingRow {
  orderNumber: string
  invoiceNumber: string
  invoiceRef: string
  invoiceDate: string     // YYYY-MM-DD (display; empty if unparseable)
  invoiceDateTime: string // YYYY-MM-DDTHH:MM:SS (drives the noon cutoff)
  thiemeEntity: string
  vatChargeType: string
  orderVat: number | null
  orderTotal: number | null
  currency: string
  manuscriptId: string
  journal: string
}

/** What the four discriminating elements actually say in the PDF. */
export interface FormatSignals {
  hasInvoicingCompany: boolean
  hasGeorgThieme: boolean
  taxLabel: 'VAT' | 'Sales Tax' | 'unknown'
  taxPercent: string
  footerPresent: boolean       // some invoices are single-page with NO footer legal block
  footerHasGermanReg: boolean
  footerHasChronosApS: boolean
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/** Extract the four format signals from the PDF's text layer. */
export function classify(text: string): FormatSignals {
  const flat = text.replace(/\s+/g, ' ')
  const n = norm(text)

  const vat = flat.match(/VAT\s*\(\s*([\d.,]+)\s*%\s*\)/i)
  const sales = flat.match(/Sales\s*Tax\s*\(\s*([\d.,]+)\s*%\s*\)/i)
  let taxLabel: FormatSignals['taxLabel'] = 'unknown'
  let taxPercent = ''
  if (vat) { taxLabel = 'VAT'; taxPercent = vat[1] }
  else if (sales) { taxLabel = 'Sales Tax'; taxPercent = sales[1] }
  else if (n.includes('salestax')) taxLabel = 'Sales Tax'
  else if (n.includes('vat')) taxLabel = 'VAT'

  return {
    hasInvoicingCompany: n.includes('invoicingcompany'),
    hasGeorgThieme: n.includes('georgthiemeverlagkg'),
    taxLabel,
    taxPercent,
    // The footer legal block only exists on multi-page invoices; single-page ones omit it.
    footerPresent: /issued (on behalf|by)|is registered at|payment instructions/i.test(flat),
    // German registration only appears in the dual footer (UStID / HRA company number).
    footerHasGermanReg: n.includes('ustid') || /hra\d/.test(n),
    footerHasChronosApS: n.includes('issuedbychronoshubaps'),
  }
}

/**
 * Format the PDF actually renders as, from the three ALWAYS-PRESENT header signals
 * (address block, invoicing-company label, tax label). The footer is deliberately
 * excluded here because single-page invoices have no footer block. MIXED = the header
 * signals disagree with each other (internally inconsistent → a rendering bug).
 */
export function detectFormat(s: FormatSignals): FormatCode {
  const aSignals = [s.hasInvoicingCompany, s.hasGeorgThieme, s.taxLabel === 'VAT']
  const count = aSignals.filter(Boolean).length
  return count === 3 ? 'A' : count === 0 ? 'B' : 'MIXED'
}

/** Expected format for an invoice, from its creation datetime. THIS is the business rule:
 *  before noon 1 Jul 2026 → Format A (old); at/after → Format B (new). */
export function expectedFormat(invoiceDateTimeISO: string): FormatCode | '' {
  if (!invoiceDateTimeISO) return ''
  return invoiceDateTimeISO < CUTOFF ? 'A' : 'B'
}

/**
 * Per-element pass/fail against the expected format. `footer` is 'N/A' when the invoice
 * has no footer block (single-page) — it is then NOT counted as a discrepancy.
 */
export function elementChecks(expected: FormatCode, s: FormatSignals): {
  invoicingCompany: boolean; addressBlock: boolean; taxLabel: boolean; footer: boolean | 'N/A'
} {
  if (expected === 'A') {
    return {
      invoicingCompany: s.hasInvoicingCompany === true,
      addressBlock: s.hasGeorgThieme === true,
      taxLabel: s.taxLabel === 'VAT',
      footer: s.footerPresent ? s.footerHasGermanReg === true : 'N/A',
    }
  }
  // expected B — US-only footer: German registration must be absent (ChronosHub ApS line).
  return {
    invoicingCompany: s.hasInvoicingCompany === false,
    addressBlock: s.hasGeorgThieme === false,
    taxLabel: s.taxLabel === 'Sales Tax',
    footer: s.footerPresent ? s.footerHasGermanReg === false : 'N/A',
  }
}

const num = (v: any): number | null => {
  if (v === '' || v == null) return null
  const n = Number(String(v).replace(/,/g, ''))
  return isNaN(n) ? null : n
}

/** Read + normalize the billing report into BillingRows. */
export function readBillingReport(reportPath: string, sheet = 'billing'): BillingRow[] {
  const raw = readExcelFile(reportPath, sheet, 0)
  return raw
    .map((r: any): BillingRow => {
      const d = parseExcelDate(r['Invoice Date'])
      return {
        orderNumber: r['Order Number'] != null ? String(r['Order Number']).trim() : '',
        invoiceNumber: r['Invoice Number'] != null ? String(r['Invoice Number']).trim() : '',
        invoiceRef: r['Invoice Ref'] != null ? String(r['Invoice Ref']).trim() : '',
        invoiceDate: d ? d.toISOString().slice(0, 10) : '',
        invoiceDateTime: d ? d.toISOString().slice(0, 19) : '',
        thiemeEntity: String(r['Thieme Entity'] ?? '').trim(),
        vatChargeType: String(r['Order Vat Charge Type'] ?? '').trim(),
        orderVat: num(r['Order Vat']),
        orderTotal: num(r['Order Total']),
        currency: String(r['Order Currency'] ?? '').trim(),
        manuscriptId: String(r['Manuscript Id'] ?? '').trim(),
        journal: String(r['Journal Name'] ?? '').trim(),
      }
    })
    .filter((r) => r.orderNumber)
}

export function pdfUrl(origin: string, orderNumber: string): string {
  return `${origin}/handlers/output/PDFRequestHandler.ashx?data=paymentconfirmation` +
    `&transactionid=${encodeURIComponent(orderNumber)}&template=InvoiceOverview&action=output&transactionkey=invoice`
}

async function extractText(bytes: Buffer): Promise<string> {
  const parser = new PDFParse({ data: bytes })
  try {
    return ((await parser.getText()).text || '').trim()
  } finally {
    await parser.destroy()
  }
}

export interface AuditRow extends BillingRow {
  expected: FormatCode | ''
  detected: FormatCode
  verdict: string
  discrepancies: number
  okInvoicingCompany: boolean | ''
  okAddressBlock: boolean | ''
  okTaxLabel: boolean | ''
  okFooter: boolean | 'N/A' | ''
  actualInvoicingCompany: boolean
  actualGeorgThieme: boolean
  actualTaxLabel: string
  actualTaxPercent: string
  actualFooter: string
  footerPresent: boolean
  pdfStatus: string
  notes: string
}

export interface AuditOptions {
  reportPath: string
  outDir: string              // dated folder for the report/JSON output
  origin: string
  cacheDir?: string           // shared, date-independent PDF cache (defaults to outDir/pdfs)
  force?: boolean             // re-download every PDF, ignoring the cache
  refreshOrders?: string[]    // re-download only these Order Numbers (re-verify fixes)
  limit?: number              // cap total invoices (validation runs)
  onlyOrders?: string[]       // restrict to specific Order Numbers (validation runs)
  batchSize?: number
  maxRetries?: number
}

/** Default folder to drop billing-report exports into (git-ignored — keeps PII out of git). */
export function defaultBillingDir(): string {
  return dataFilesDir('billing')
}

/**
 * Resolve which billing report to audit:
 *   - explicit path (INVOICE_REPORT) wins;
 *   - otherwise the NEWEST *.xlsx in src/data/files/billing/ (ignores Excel ~$ lock files).
 * Throws a clear, actionable error if nothing is found.
 */
export function resolveBillingReport(explicit?: string, billingDir = defaultBillingDir()): string {
  if (explicit && explicit.trim()) {
    if (!fs.existsSync(explicit)) throw new Error(`INVOICE_REPORT not found: ${explicit}`)
    return explicit
  }
  if (!fs.existsSync(billingDir)) {
    throw new Error(`No billing report. Create ${billingDir} and drop your "Billing Report *.xlsx" export there (or set INVOICE_REPORT=).`)
  }
  const files = fs.readdirSync(billingDir)
    .filter((f) => /\.xlsx$/i.test(f) && !f.startsWith('~$'))
    .map((f) => ({ f, m: fs.statSync(path.join(billingDir, f)).mtimeMs }))
    .sort((a, b) => b.m - a.m)
  if (!files.length) {
    throw new Error(`No .xlsx found in ${billingDir}. Drop your billing-report export there (or set INVOICE_REPORT=).`)
  }
  return path.join(billingDir, files[0].f)
}

/** Download (cached) + parse + classify every invoice; write the audit workbook. */
export async function runInvoiceFormatAudit(page: Page, opts: AuditOptions) {
  const { reportPath, outDir, origin } = opts
  const batchSize = opts.batchSize ?? 6
  const maxRetries = opts.maxRetries ?? 4
  const force = opts.force ?? false
  const refreshSet = new Set((opts.refreshOrders ?? []).map((o) => String(o).trim()))
  // PDF cache lives OUTSIDE the dated output folder so re-runs across days reuse downloads.
  const pdfDir = opts.cacheDir ?? path.join(outDir, 'pdfs')
  fs.mkdirSync(pdfDir, { recursive: true })
  fs.mkdirSync(outDir, { recursive: true })
  if (force) console.log('INVOICE_FORCE=1 → re-downloading every PDF (ignoring cache)')
  if (refreshSet.size) console.log(`Refreshing ${refreshSet.size} order(s): ${[...refreshSet].join(', ')}`)

  let rows = readBillingReport(reportPath)
  if (opts.onlyOrders?.length) {
    const set = new Set(opts.onlyOrders.map((o) => String(o).trim()))
    rows = rows.filter((r) => set.has(r.orderNumber))
  }
  if (opts.limit && opts.limit > 0) rows = rows.slice(0, opts.limit)
  console.log(`Auditing ${rows.length} invoice(s) → ${outDir}`)

  const results: AuditRow[] = []
  let done = 0

  const processOne = async (r: BillingRow): Promise<AuditRow> => {
    const base: AuditRow = {
      ...r,
      expected: expectedFormat(r.invoiceDateTime),
      detected: 'ERROR',
      verdict: '',
      discrepancies: 0,
      okInvoicingCompany: '', okAddressBlock: '', okTaxLabel: '', okFooter: '',
      actualInvoicingCompany: false, actualGeorgThieme: false,
      actualTaxLabel: '', actualTaxPercent: '', actualFooter: '', footerPresent: false,
      pdfStatus: '', notes: '',
    }

    // 1. Download (cached). Cache is bypassed by INVOICE_FORCE or a per-order refresh
    //    (invoices can be re-generated, so a stale cache would hide a fix).
    const file = path.join(pdfDir, `${r.orderNumber}.pdf`)
    let bytes: Buffer | null = null
    const mayUseCache = !force && !refreshSet.has(r.orderNumber)
    if (mayUseCache && fs.existsSync(file) && fs.statSync(file).size > 1024) {
      bytes = fs.readFileSync(file)
      base.pdfStatus = 'cached'
    } else {
      for (let attempt = 1; attempt <= maxRetries && !bytes; attempt++) {
        try {
          const res = await page.request.get(pdfUrl(origin, r.orderNumber), { timeout: 60000 })
          const b = Buffer.from(await res.body())
          if (res.status() === 200 && b.subarray(0, 5).toString('latin1') === '%PDF-' && b.length > 1024) {
            fs.writeFileSync(file, b)
            bytes = b
            base.pdfStatus = `200 (${b.length}B)`
          } else if (attempt === maxRetries) {
            base.pdfStatus = `HTTP ${res.status()} / ${b.length}B / not-a-pdf`
          }
        } catch (e: any) {
          if (attempt === maxRetries) base.pdfStatus = `error: ${String(e?.message || e).slice(0, 80)}`
        }
        if (!bytes && attempt < maxRetries) await new Promise((rs) => setTimeout(rs, 2 ** attempt * 500))
      }
    }

    if (!bytes) {
      base.detected = 'ERROR'
      base.verdict = 'Download error'
      base.notes = 'Could not fetch a valid PDF'
      return base
    }

    // 2. Parse + classify.
    let text = ''
    try { text = await extractText(bytes) } catch (e: any) { base.notes = `parse error: ${e?.message}` }
    if (!text) {
      base.detected = 'ERROR'
      base.verdict = 'Parse error (no text layer)'
      return base
    }
    const sig = classify(text)
    base.detected = detectFormat(sig)
    base.actualInvoicingCompany = sig.hasInvoicingCompany
    base.actualGeorgThieme = sig.hasGeorgThieme
    base.actualTaxLabel = sig.taxLabel
    base.actualTaxPercent = sig.taxPercent
    base.footerPresent = sig.footerPresent
    base.actualFooter = !sig.footerPresent
      ? 'none (single-page)'
      : sig.footerHasGermanReg ? 'German+US reg' : sig.footerHasChronosApS ? 'US-only (ChronosHub ApS)' : 'present (unrecognized)'

    // 3. Verdict vs expected.
    if (!base.expected) {
      base.verdict = 'No invoice date in report'
      return base
    }
    const c = elementChecks(base.expected, sig)
    base.okInvoicingCompany = c.invoicingCompany
    base.okAddressBlock = c.addressBlock
    base.okTaxLabel = c.taxLabel
    base.okFooter = c.footer

    // Footer counts only when present; the 3 header elements always count.
    const counted = [c.invoicingCompany, c.addressBlock, c.taxLabel]
    if (typeof c.footer === 'boolean') counted.push(c.footer)
    const fails = counted.filter((x) => x === false).length
    const headerFails = [c.invoicingCompany, c.addressBlock, c.taxLabel].filter((x) => !x).length
    base.discrepancies = fails
    base.verdict = fails === 0
      ? 'Compliant'
      : headerFails === 3 ? 'Completely wrong (opposite format)' : `Partial (${fails} element(s) off)`

    const notes: string[] = []
    if (base.detected === 'MIXED') notes.push('internally inconsistent (MIXED header signals)')
    if (!sig.footerPresent) notes.push('no footer block (single-page invoice)')
    if (base.notes) notes.unshift(base.notes)
    base.notes = notes.join('; ')
    return base
  }

  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize)
    const settled = await Promise.all(batch.map(processOne))
    results.push(...settled)
    done += batch.length
    process.stdout.write(`\rProcessed ${done}/${rows.length}`)
  }
  console.log('')

  writeAuditWorkbook(outDir, results)
  return results
}

/** Console-facing column shape (ordered, readable headers). */
function toSheetRow(r: AuditRow) {
  const yn = (v: boolean | 'N/A' | '') => (v === '' ? '' : v === 'N/A' ? 'N/A' : v ? 'OK' : 'FAIL')
  return {
    'Invoice Number': r.invoiceNumber,
    'Order Number': r.orderNumber,
    'Invoice Date': r.invoiceDate,
    'Invoice DateTime': r.invoiceDateTime.replace('T', ' '),
    'Expected': r.expected,
    'Detected': r.detected,
    'Verdict': r.verdict,
    'Discrepancies': r.discrepancies,
    'Invoicing Company': yn(r.okInvoicingCompany),
    'Address Block': yn(r.okAddressBlock),
    'Tax Label': yn(r.okTaxLabel),
    'Footer': yn(r.okFooter),
    'Actual: Invoicing Co?': r.actualInvoicingCompany ? 'yes' : 'no',
    'Actual: Georg Thieme?': r.actualGeorgThieme ? 'yes' : 'no',
    'Actual: Tax': r.actualTaxLabel + (r.actualTaxPercent ? ` (${r.actualTaxPercent}%)` : ''),
    'Actual: Footer': r.actualFooter,
    'Footer Present': r.footerPresent ? 'yes' : 'no',
    'Report: Thieme Entity': r.thiemeEntity,
    'Report: VAT Charge Type': r.vatChargeType,
    'Report: Order VAT': r.orderVat ?? '',
    'Report: Order Total': r.orderTotal ?? '',
    'Currency': r.currency,
    'Manuscript ID': r.manuscriptId,
    'Journal': r.journal,
    'PDF Status': r.pdfStatus,
    'Notes': r.notes,
  }
}

export function writeAuditWorkbook(outDir: string, results: AuditRow[]) {
  const all = results.map(toSheetRow)
  const issues = results.filter((r) => r.verdict !== 'Compliant').map(toSheetRow)

  // Summary counts.
  const byVerdict: Record<string, number> = {}
  for (const r of results) byVerdict[r.verdict] = (byVerdict[r.verdict] || 0) + 1
  const summary = Object.entries(byVerdict)
    .sort((a, b) => b[1] - a[1])
    .map(([Verdict, Count]) => ({ Verdict, Count }))
  summary.push({ Verdict: 'TOTAL', Count: results.length })

  const xlsxPath = path.join(outDir, 'invoice-format-audit.xlsx')
  const jsonPath = path.join(outDir, 'invoice-format-audit.json')
  fs.writeFileSync(jsonPath, JSON.stringify(results, null, 2), 'utf-8')

  try {
    upsertExcelSheet(xlsxPath, 'Summary', summary)
    upsertExcelSheet(xlsxPath, 'Discrepancies', issues.length ? issues : [{ Note: 'No discrepancies found' }])
    upsertExcelSheet(xlsxPath, 'All Invoices', all)
  } catch (err: any) {
    if (String(err?.message || err).includes('EBUSY')) {
      const alt = path.join(outDir, `invoice-format-audit-${Date.now()}.xlsx`)
      writeExcelFile(all, alt, 'All Invoices')
      console.log(`⚠️  ${xlsxPath} locked — wrote ${alt} instead`)
    } else throw err
  }

  console.log('\n' + '─'.repeat(70))
  for (const s of summary) console.log(`  ${s.Verdict.padEnd(38)} ${s.Count}`)
  console.log('─'.repeat(70))
  console.log(`📊 ${xlsxPath}`)
  console.log(`📄 ${jsonPath}`)
  return { xlsxPath, jsonPath, summary }
}
