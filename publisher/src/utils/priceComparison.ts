import { upsertExcelSheet, writeExcelFile } from './excelUtils'
import { outputDir } from './paths'
import * as fs from 'fs'
import * as path from 'path'

/**
 * Shared price-comparison logic for the Thieme audit tools.
 *
 * Both journalFinderPriceAudit.spec.ts and journalManagerPriceAudit.spec.ts call
 * `buildPriceComparison(dir)` at the end of their run. Whichever finishes second
 * (when BOTH JSONs are present) produces the up-to-date "Comparison" sheet — so
 * you never have to run a separate comparison step. journalPriceComparison.spec.ts
 * is a thin manual/offline wrapper over the same function.
 */

export interface ComparisonCounts {
  Equal: number
  'Not Equal': number
  'No price': number
  'No JM match': number
}

export interface ComparisonResult {
  built: boolean
  reason?: string
  counts?: ComparisonCounts
  excelTarget?: string
  rowCount?: number
  mismatches?: any[]
}

// Anchored to the publisher root (not process.cwd()) so CLI and VS Code-extension
// runs share one output/journalfinder tree instead of scattering across two roots.
const auditRoot = () => outputDir('journalfinder')

/** Date-stamped output folder shared by both audits: output/journalfinder/<profile>-<YYYY-MM-DD>. */
export function auditOutputDir(profile: string): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  const today = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
  return path.join(auditRoot(), `${profile || 'unknown'}-${today}`)
}

/** For manual/offline re-runs: AUDIT_DIR env, else the newest folder holding both JSONs. */
export function resolveAuditDir(): string {
  if (process.env.AUDIT_DIR) return process.env.AUDIT_DIR
  const root = auditRoot()
  if (!fs.existsSync(root)) {
    throw new Error(`No audit output at ${root}. Run the JournalFinder + Journal Manager audits first.`)
  }
  const dirs = fs
    .readdirSync(root)
    .map((d) => path.join(root, d))
    .filter(
      (p) =>
        fs.statSync(p).isDirectory() &&
        fs.existsSync(path.join(p, 'prices.json')) &&
        fs.existsSync(path.join(p, 'journalmanager-prices.json'))
    )
    .sort() // <profile>-YYYY-MM-DD sorts chronologically
  if (dirs.length === 0) {
    throw new Error(
      'No folder contains both prices.json and journalmanager-prices.json. ' +
        'Run journalFinderPriceAudit + journalManagerPriceAudit first.'
    )
  }
  return dirs[dirs.length - 1]
}

/** JournalFinder price string ("1,790.00") → number, blank/"" → null. */
function parseJfPrice(v: any): number | null {
  if (v == null) return null
  const s = String(v).replace(/,/g, '').trim()
  if (s === '') return null
  const n = Number(s)
  return isNaN(n) ? null : n
}

/**
 * Reads prices.json (JournalFinder) + journalmanager-prices.json (JM) from `dir`.
 * If BOTH exist, writes comparison.json + a "Comparison" sheet into prices.xlsx and
 * returns the counts. If one JSON is missing, returns { built:false, reason } so the
 * caller (an audit spec) can invoke it unconditionally.
 *
 * One row per JournalFinder license per currency IT DISPLAYS (JM-only currencies
 * like GBP are out of scope). Join key: JournalFinder pkid === JM journalLicenseId.
 * Status: Equal / Not Equal / No price (neither side has a positive APC) / No JM match.
 */
export function buildPriceComparison(dir: string): ComparisonResult {
  const jfPath = path.join(dir, 'prices.json')
  const jmPath = path.join(dir, 'journalmanager-prices.json')
  if (!fs.existsSync(jfPath)) {
    return { built: false, reason: 'prices.json (JournalFinder) not found — run journalFinderPriceAudit' }
  }
  if (!fs.existsSync(jmPath)) {
    return { built: false, reason: 'journalmanager-prices.json not found — run journalManagerPriceAudit' }
  }

  const jf = JSON.parse(fs.readFileSync(jfPath, 'utf-8'))
  const jm = JSON.parse(fs.readFileSync(jmPath, 'utf-8'))

  // JM lookup by journalLicenseId (== JournalFinder pkid). `prices` = active price per currency.
  const jmByPkid = new Map<string, { title: string; licenseId: string; prices: Record<string, number> }>()
  for (const j of jm.journals ?? []) {
    for (const l of j.licenses ?? []) {
      jmByPkid.set(String(l.journalLicenseId), { title: j.name, licenseId: l.licenseId, prices: l.prices ?? {} })
    }
  }

  const rows: any[] = []
  const counts: ComparisonCounts = { Equal: 0, 'Not Equal': 0, 'No price': 0, 'No JM match': 0 }
  for (const journal of jf.journals ?? []) {
    for (const option of journal.options ?? []) {
      const match = jmByPkid.get(String(option.pkid))
      for (const cur of Object.keys(option.listPrice ?? {})) {
        const jfPrice = parseJfPrice(option.listPrice?.[cur])
        const jmPrice = match ? match.prices[cur] ?? null : null
        const jfHas = jfPrice != null && jfPrice > 0
        const jmHas = jmPrice != null && jmPrice > 0

        let status: keyof ComparisonCounts
        if (!match) status = 'No JM match'
        else if (!jfHas && !jmHas) status = 'No price'
        else status = jfPrice === jmPrice ? 'Equal' : 'Not Equal'
        counts[status]++

        // Signed gap (JM − JF): 0 when Equal, blank unless both sides are numeric.
        const difference = jfPrice != null && jmPrice != null ? jmPrice - jfPrice : ''

        rows.push({
          'JournalFinder Title': journal.title,
          'Journal Manager Title': match ? match.title : '',
          'eISSN': journal.eISSN ?? '',
          'License': option.value,
          'Currency': cur,
          'JournalFinder Price': jfPrice ?? '',
          'Journal Manager Price': jmPrice ?? '',
          'Difference (JM - JF)': difference,
          'Status': status,
          'Screenshot': option.screenshot ?? '',
          'PKID': option.pkid,
        })
      }
    }
  }

  // Mismatches first, then unmatched, then Equal, then No-price noise last.
  const rank: Record<string, number> = { 'Not Equal': 0, 'No JM match': 1, Equal: 2, 'No price': 3 }
  rows.sort(
    (a, b) =>
      rank[a.Status] - rank[b.Status] ||
      String(a['JournalFinder Title']).localeCompare(String(b['JournalFinder Title'])) ||
      String(a.License).localeCompare(String(b.License)) ||
      String(a.Currency).localeCompare(String(b.Currency))
  )

  fs.writeFileSync(
    path.join(dir, 'comparison.json'),
    JSON.stringify({ folder: dir, comparedAt: new Date().toISOString(), counts, rows }, null, 2),
    'utf-8'
  )

  const xlsxPath = path.join(dir, 'prices.xlsx')
  let excelTarget = xlsxPath
  try {
    upsertExcelSheet(xlsxPath, 'Comparison', rows)
  } catch (err: any) {
    if (String(err?.message || err).includes('EBUSY') || String(err?.code) === 'EBUSY') {
      excelTarget = path.join(dir, 'comparison.xlsx')
      writeExcelFile(rows, excelTarget, 'Comparison')
    } else {
      throw err
    }
  }

  return {
    built: true,
    counts,
    excelTarget,
    rowCount: rows.length,
    mismatches: rows.filter((r) => r.Status === 'Not Equal'),
  }
}
