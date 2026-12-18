/**
 * invoiceReconcile.ts  (tools — NOT in the CI matrix)
 *
 * COL-645 — "Compare counts article-list [new] vs actionlist [old]".
 * Pulls the invoice set from BOTH surfaces on the same authenticated origin and diffs them per
 * status category, so we can list the articles that appear in one and not the other.
 *
 *   OLD (Invoice Management / actionlist): a hidden JSON endpoint
 *     GET /dynamic.aspx?data=ActionListAjax&template=ajaxActionListData&ajaxmode=1&limit=&offset=
 *     Rows carry `publisherreferenceid` (manuscript), `invoiceid`, `status` (label), `publicationid`.
 *     NB: the row `statusid` field is unreliable (came back constant) — categorise off the `status` LABEL.
 *
 *   NEW (Invoice List / app): the same `invoicemanagement` POST the app fires. We observe it on load,
 *     then replay it per statusId bucket (rows cap at 100 → paginate by offset). Categorise off `statusId`.
 *
 * No DOM scraping — both sides are read as data via the page's authenticated request context.
 */
import type { Page } from '@playwright/test'
import { envConfig } from '@config/environment.config'
import { Logger } from '@utils/logger'
import * as XLSX from 'xlsx'
import * as fs from 'fs'
import * as path from 'path'

export interface ReconRow {
  manuscriptId: string
  invoiceId: string
  invoiceRef: string
  category: string
  rawStatus: string
  publicationId: string
}

export interface CategoryCount {
  category: string
  oldCount: number
  newCount: number
}

export type DiscrepancyType = 'MISSING FROM NEW' | 'MISSING FROM OLD' | 'CATEGORY MISMATCH'

export interface DiscrepancyRow {
  Type: DiscrepancyType
  Category: string
  'Manuscript ID': string
  'Invoice ID': string
  'Invoice ref': string
  Detail: string
}

export interface ReconReport {
  profileId: string
  baseUrl: string
  oldTotal: number
  newTotal: number
  categoryCounts: CategoryCount[]
  /** Per-invoice differences, keyed on invoiceId (always present, unlike manuscriptId). */
  discrepancies: DiscrepancyRow[]
  unmapped: { side: 'old' | 'new'; rawStatus: string; count: number }[]
}

export const CATEGORY_ORDER = [
  'Accepted pending invoice',
  'Invoice received',
  'Awaiting approval',
  'Payment pending',
  'Payment completed',
  'Cancelled',
] as const

// Both surfaces filter reliably by a `status` query param, but their per-row status fields/labels
// are NOT reliable (old label lumps "Invoice received" under "Accepted pending"; per-row statusId is
// constant). So we categorise by the QUERIED bucket code, whose counts match the tab badges exactly.
// NEW Invoice List `status` query code → category.
const NEW_STATUS_CATEGORY: Record<number, string> = {
  6: 'Accepted pending invoice',
  7: 'Invoice received',
  8: 'Awaiting approval',
  4: 'Payment pending',
  5: 'Payment completed',
  12: 'Cancelled',
}

// OLD ActionList `status` query code → category (code 3 = Invoice received, 6 = Accepted pending;
// verified on demo-publisher against the tab badges). Old "Awaiting approval" (8) is unverified —
// 0 on publishers; confirm on an institution before trusting institution runs.
const OLD_STATUS_CATEGORY: Record<number, string> = {
  6: 'Accepted pending invoice',
  3: 'Invoice received',
  8: 'Awaiting approval',
  4: 'Payment pending',
  5: 'Payment completed',
  12: 'Cancelled',
}

// Fallback for orphan rows outside the known buckets — categorise by the human label.
const OLD_LABEL_CATEGORY: Record<string, string> = {
  'accepted pending invoice': 'Accepted pending invoice',
  'invoice received': 'Invoice received',
  'awaiting approval': 'Awaiting approval',
  'approval pending': 'Awaiting approval',
  'payment pending': 'Payment pending',
  'payment completed': 'Payment completed',
  'payment complete': 'Payment completed',
  'cancelled': 'Cancelled',
  'invoice cancelled': 'Cancelled',
}
function categoryFromOldLabel(label: string): string {
  return OLD_LABEL_CATEGORY[(label ?? '').trim().toLowerCase()] ?? `??OLD:${(label ?? '').trim()}`
}

// True origin + any profile query (institution bases carry `?profile=chronos`, which selects the
// tenant context and must be preserved on the page navigations).
function site(): { origin: string; query: string } {
  const u = new URL(envConfig.getConfig().baseUrl)
  return { origin: u.origin, query: u.search }
}

const REQ_TIMEOUT = 120000

/** GET/POST with a generous timeout and a couple of retries — prod pulls can be large and slow. */
async function requestWithRetry(
  fn: () => Promise<import('@playwright/test').APIResponse>,
  label: string,
): Promise<import('@playwright/test').APIResponse | null> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const resp = await fn()
      if (resp.ok()) return resp
      Logger.warn(`${label}: HTTP ${resp.status()} (attempt ${attempt}/3)`)
    } catch (e) {
      Logger.warn(`${label}: ${(e as Error).message.split('\n')[0]} (attempt ${attempt}/3)`)
    }
  }
  return null
}

/** GET the ActionListAjax endpoint for one status bucket (or all), offset-paginated. */
async function fetchOldBucket(page: Page, base: string, statusCode?: number): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = []
  const PAGE = 500
  let offset = 0
  while (true) {
    const s = statusCode != null ? `&status=${statusCode}` : ''
    const url = `${base}/dynamic.aspx?data=ActionListAjax&template=ajaxActionListData&ajaxmode=1${s}&sort=log&order=desc&limit=${PAGE}&offset=${offset}`
    const resp = await requestWithRetry(() => page.request.get(url, { timeout: REQ_TIMEOUT }), `OLD status=${statusCode ?? 'all'} offset=${offset}`)
    if (!resp) break
    const batch: Record<string, unknown>[] = (JSON.parse(await resp.text()).rows) ?? []
    out.push(...batch)
    if (batch.length < PAGE) break
    offset += PAGE
  }
  return out
}

/** OLD — Invoice Management / actionlist. Fetch per status bucket (authoritative category), then an
 *  all-sweep to catch any row outside the known buckets. Deduped by invoiceId. */
export async function fetchOldActionList(page: Page): Promise<ReconRow[]> {
  const { origin: base, query } = site()
  await page.goto(`${base}/actionlist${query}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  const byKey = new Map<string, ReconRow>()
  const add = (r: Record<string, unknown>, category: string) => {
    const invoiceId = String(r.invoiceid ?? '').trim()
    const key = invoiceId || `${String(r.publicationid)}:${String(r.status)}`
    if (byKey.has(key)) return
    byKey.set(key, {
      manuscriptId: String(r.publisherreferenceid ?? '').trim(),
      invoiceId,
      invoiceRef: String(r.invoicereference ?? '').trim(),
      category,
      rawStatus: String(r.status ?? '').trim(),
      publicationId: String(r.publicationid ?? '').trim(),
    })
  }
  for (const [code, category] of Object.entries(OLD_STATUS_CATEGORY)) {
    const batch = await fetchOldBucket(page, base, Number(code))
    for (const r of batch) add(r, category)
    if (batch.length) Logger.info(`OLD status ${code} (${category}): ${batch.length} rows`)
  }
  // Orphan sweep: rows not seen in any bucket (categorise by label so nothing is silently dropped).
  let orphans = 0
  for (const r of await fetchOldBucket(page, base)) {
    const invoiceId = String(r.invoiceid ?? '').trim()
    const key = invoiceId || `${String(r.publicationid)}:${String(r.status)}`
    if (byKey.has(key)) continue
    add(r, categoryFromOldLabel(String(r.status ?? '')))
    orphans++
  }
  if (orphans) Logger.warn(`OLD: ${orphans} row(s) outside known buckets — categorised by label`)
  const rows = [...byKey.values()]
  Logger.info(`OLD actionlist: ${rows.length} unique rows`)
  return rows
}

/** NEW — Invoice List / app, via the observed `invoicemanagement` POST replayed per statusId bucket. */
export async function fetchNewInvoiceList(page: Page): Promise<ReconRow[]> {
  const { origin: base, query } = site()
  let captured: { url: string; headers: Record<string, string>; postData: string | null } | null = null
  const onReq = (req: import('@playwright/test').Request) => {
    if (!captured && req.url().toLowerCase().includes('invoicemanagement') && req.method() === 'POST') {
      captured = { url: req.url(), headers: req.headers(), postData: req.postData() }
    }
  }
  page.on('request', onReq)
  await page.goto(`${base}/app/invoice-list${query}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.locator("div[class='invoice-list__list']").waitFor({ state: 'visible', timeout: 60000 }).catch(() => {})
  await page.waitForTimeout(3000)
  page.off('request', onReq)
  if (!captured) throw new Error('COL-645: could not capture the invoicemanagement request on the new Invoice List')
  const cap = captured as { url: string; headers: Record<string, string>; postData: string | null }

  let basePayload: Record<string, unknown> = {}
  try { basePayload = JSON.parse(cap.postData || '{}') } catch { /* keep {} */ }
  const headers = { ...cap.headers }
  delete headers['content-length']

  const rows: ReconRow[] = []
  const seen = new Set<string>()
  const ROWS = 100
  for (const [code, category] of Object.entries(NEW_STATUS_CATEGORY)) {
    const statusId = Number(code)
    let offset = 0
    let fetched = 0
    while (true) {
      const payload = { ...basePayload, rows: ROWS, offset, status: statusId, searchQuery: '', tags: [] }
      const resp = await requestWithRetry(() => page.request.post(cap.url, { headers, data: payload, timeout: REQ_TIMEOUT }), `NEW status=${statusId} offset=${offset}`)
      if (!resp) break
      const body = JSON.parse(await resp.text())
      const batch: Record<string, unknown>[] = body.invoices ?? []
      for (const inv of batch) {
        const invoiceId = String(inv.invoiceId ?? '').trim()
        const key = invoiceId || `${String(inv.publicationId)}:${statusId}`
        if (seen.has(key)) continue
        seen.add(key)
        rows.push({
          manuscriptId: String(inv.publisherReferenceId ?? '').trim(),
          invoiceId,
          invoiceRef: String(inv.invoiceReference ?? '').trim(),
          category, // authoritative: the queried bucket, not the unreliable per-row statusId
          rawStatus: String(inv.statusId ?? statusId),
          publicationId: String(inv.publicationId ?? '').trim(),
        })
        fetched++
      }
      if (batch.length < ROWS) break
      offset += ROWS
    }
    if (fetched) Logger.info(`NEW status ${statusId} (${category}): ${fetched} rows`)
  }
  Logger.info(`NEW invoice-list: ${rows.length} unique rows`)
  return rows
}

/** Index rows by invoiceId (always present). Falls back to publicationId+category when an id is blank. */
function indexByInvoice(rows: ReconRow[]): Map<string, ReconRow> {
  const m = new Map<string, ReconRow>()
  for (const r of rows) {
    const key = r.invoiceId || `pub:${r.publicationId}:${r.category}`
    if (!m.has(key)) m.set(key, r)
  }
  return m
}

export function reconcile(oldRows: ReconRow[], newRows: ReconRow[]): ReconReport {
  const cfg = envConfig.getConfig()
  const cats = new Set<string>([...CATEGORY_ORDER, ...oldRows.map((r) => r.category), ...newRows.map((r) => r.category)])
  const categoryCounts: CategoryCount[] = [...cats]
    .sort((a, b) => (CATEGORY_ORDER.indexOf(a as never) + 1 || 99) - (CATEGORY_ORDER.indexOf(b as never) + 1 || 99))
    .map((category) => ({
      category,
      oldCount: oldRows.filter((r) => r.category === category).length,
      newCount: newRows.filter((r) => r.category === category).length,
    }))

  // Per-invoice diff keyed on invoiceId (article-audit pattern, but the invoice number is unique and
  // always present — so blank-manuscript orphan records surface instead of being silently skipped).
  const oldById = indexByInvoice(oldRows)
  const newById = indexByInvoice(newRows)
  const discrepancies: DiscrepancyRow[] = []

  for (const [id, o] of oldById) {
    if (!newById.has(id)) {
      discrepancies.push({
        Type: 'MISSING FROM NEW',
        Category: o.category,
        'Manuscript ID': o.manuscriptId,
        'Invoice ID': o.invoiceId,
        'Invoice ref': o.invoiceRef,
        Detail: '',
      })
    }
  }
  for (const [id, n] of newById) {
    if (!oldById.has(id)) {
      discrepancies.push({
        Type: 'MISSING FROM OLD',
        Category: n.category,
        'Manuscript ID': n.manuscriptId,
        'Invoice ID': n.invoiceId,
        'Invoice ref': n.invoiceRef,
        Detail: '',
      })
    }
  }
  // Same invoice on both sides but in a different category (bucket moved between surfaces).
  for (const [id, o] of oldById) {
    const n = newById.get(id)
    if (n && n.category !== o.category) {
      discrepancies.push({
        Type: 'CATEGORY MISMATCH',
        Category: `${o.category} → ${n.category}`,
        'Manuscript ID': o.manuscriptId || n.manuscriptId,
        'Invoice ID': o.invoiceId,
        'Invoice ref': o.invoiceRef,
        Detail: `Old: ${o.category} — New: ${n.category}`,
      })
    }
  }
  const typeRank: Record<DiscrepancyType, number> = { 'MISSING FROM NEW': 0, 'MISSING FROM OLD': 1, 'CATEGORY MISMATCH': 2 }
  discrepancies.sort((a, b) => typeRank[a.Type] - typeRank[b.Type] || a.Category.localeCompare(b.Category) || a['Invoice ID'].localeCompare(b['Invoice ID']))

  // Surface anything we couldn't map to a known category (never silently drop).
  const unmapped: ReconReport['unmapped'] = []
  for (const [side, rows] of [['old', oldRows], ['new', newRows]] as const) {
    const byRaw = new Map<string, number>()
    for (const r of rows.filter((x) => x.category.startsWith('??'))) byRaw.set(r.rawStatus, (byRaw.get(r.rawStatus) ?? 0) + 1)
    for (const [rawStatus, count] of byRaw) unmapped.push({ side, rawStatus, count })
  }

  return {
    profileId: cfg.api.profileId,
    baseUrl: cfg.baseUrl,
    oldTotal: oldRows.length,
    newTotal: newRows.length,
    categoryCounts,
    discrepancies,
    unmapped,
  }
}

/** Compact per-category table + discrepancy tallies for the console/log. */
export function summarize(report: ReconReport): string {
  const lines: string[] = []
  lines.push(`COL-645 reconcile — ${report.profileId} (${report.baseUrl})`)
  lines.push(`OLD total ${report.oldTotal} | NEW total ${report.newTotal}`)
  lines.push(`${'Category'.padEnd(26)} ${'old'.padStart(5)} ${'new'.padStart(5)}`)
  for (const c of report.categoryCounts) {
    lines.push(`${c.category.padEnd(26)} ${String(c.oldCount).padStart(5)} ${String(c.newCount).padStart(5)}`)
  }
  const byType = (t: DiscrepancyType) => report.discrepancies.filter((d) => d.Type === t).length
  lines.push(`Discrepancies: ${report.discrepancies.length} (missing-from-new ${byType('MISSING FROM NEW')}, missing-from-old ${byType('MISSING FROM OLD')}, category-mismatch ${byType('CATEGORY MISMATCH')})`)
  if (report.unmapped.length) lines.push(`⚠️ Unmapped statuses: ${report.unmapped.map((u) => `${u.side}:${u.rawStatus}×${u.count}`).join(', ')}`)
  return lines.join('\n')
}

/**
 * Writes the reconcile as an Excel workbook (Summary + Discrepancies) to src/data/downloadedFiles,
 * matching the article-list old-vs-new audit output. Discrepancies are keyed on invoice ID. Returns the path.
 */
export function writeReportExcel(report: ReconReport): string {
  const siteName = report.baseUrl.replace(/^https?:\/\//i, '').replace(/\/$/, '').replace(/[\\/:*?"<>|]/g, '_')
  const outDir = path.join(process.cwd(), 'src', 'data', 'downloadedFiles')
  fs.mkdirSync(outDir, { recursive: true })
  const filePath = path.join(outDir, `COL645-${report.profileId || siteName}.xlsx`)
  const wb = XLSX.utils.book_new()

  const byType = (t: DiscrepancyType) => report.discrepancies.filter((d) => d.Type === t).length

  // Summary sheet — header block, per-category counts, and discrepancy tallies.
  const summary: (string | number)[][] = [
    ['Ticket', 'COL-645 - Invoice List [new] vs Action List [old]'],
    ['Site', siteName],
    ['Profile', report.profileId],
    ['Generated At', new Date().toISOString()],
    ['Old total (invoices)', report.oldTotal],
    ['New total (invoices)', report.newTotal],
    [],
    ['Category', 'Old', 'New'],
    ...report.categoryCounts.map((c) => [c.category, c.oldCount, c.newCount]),
    [],
    ['Discrepancies (by invoice ID)', report.discrepancies.length],
    ['  Missing from new', byType('MISSING FROM NEW')],
    ['  Missing from old', byType('MISSING FROM OLD')],
    ['  Category mismatch', byType('CATEGORY MISMATCH')],
  ]
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summary), 'Summary')

  // Discrepancies sheet — one row per invoice that differs between the two surfaces.
  const discSheet = XLSX.utils.json_to_sheet(
    report.discrepancies.length
      ? report.discrepancies
      : [{ Type: 'No discrepancies', Category: '', 'Manuscript ID': '', 'Invoice ID': '', 'Invoice ref': '', Detail: '' }],
  )
  XLSX.utils.book_append_sheet(wb, discSheet, 'Discrepancies')

  try {
    XLSX.writeFile(wb, filePath) // overwrites the existing file
  } catch (e) {
    // Most common cause: the file is open in Excel (Windows locks it). Fail with a clear hint.
    throw new Error(`Could not write ${path.basename(filePath)} — is it open in Excel? Close it and re-run. (${(e as Error).message})`)
  }
  Logger.info(`📊 Excel report saved → ${filePath}`)
  return filePath
}
