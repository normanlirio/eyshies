/**
 * journalManagerPriceAudit.spec.ts  (tools — NOT in the CI matrix)
 *
 * Pulls Journal Manager prices for a profile straight from the platform API and
 * writes them as a "Journal Manager Prices" sheet INTO the same prices.xlsx the
 * JournalFinder audit produced — so the two can be compared side by side.
 *
 * Flow:
 *   1. Log into <profile>.chronoshub.io and capture the Bearer token.
 *   2. GET  /Core/JournalManagement/JournalOverview/<profile>   → list of journals.
 *   3. GET  /Core/JournalManagement/Journal/<profile>/<issn>     → per-journal detail
 *      (licenses[] + journalLicensePrices[]).
 *   4. Flatten to one row per license (journalLicenseId = the JournalFinder pkid),
 *      computing the active List Price per currency (see activePrice).
 *
 * Price rule: per currency, take the tranche active as of the run date; if several
 * are active take the highest; if none is active fall back to the overall max.
 * (On real data this yields the same "highest" value JournalFinder displays.)
 *
 * Output: appended to the latest output/journalfinder/<profile>-<date>/prices.xlsx
 * as a new sheet, plus journalmanager-prices.json beside it.
 *
 * Run (prod / thieme):
 *   ENVIRONMENT=prod \
 *   PROD_BASE_URL=https://thieme.chronoshub.io/ \
 *   PROD_API_PROFILE_ID=thieme \
 *   npx playwright test tests/tools/journalManagerPriceAudit.spec.ts --project=chromium --headed --reporter=line
 */

import { test, expect } from '@playwright/test'
import { envConfig } from '../../src/config/environment.config'
import { LoginPage } from '../../src/pages/LoginPage'
import { upsertExcelSheet, writeExcelFile } from '../../src/utils/excelUtils'
import { auditOutputDir, buildPriceComparison } from '../../src/utils/priceComparison'
import { captureMismatchEvidence } from '../../src/utils/mismatchEvidence'
import * as fs from 'fs'
import * as path from 'path'

const REQUEST_TIMEOUT = 60000

interface JLPrice {
  currencyTypeId: string
  price: number
  activeDate: string
  endDate: string
  publishingChargeTypeId?: number
}
interface JMLicense {
  journalLicenseId: number
  licenseId: string
  version: string
  embargo: number
  publishingOptionAgreementId: number
  hiddenFromAuthors: boolean
  journalLicensePrices: JLPrice[]
}
interface JMJournalDetail {
  id: string
  name: string
  issn: string
  eissn: string
  openAccessStatus: string
  isActive: boolean
  licenses: JMLicense[]
}

/**
 * The current List Price for a currency = the HIGHEST price among tranches ACTIVE
 * as of `runDate` (activeDate ≤ now ≤ endDate). Returns null if the currency has
 * no active tranche — a discontinued/expired price is NOT resurrected, matching
 * what JournalFinder actually offers (e.g. a EUR price that only had a 2025 tranche
 * is gone in 2026, even if USD/CHF continue).
 */
function activePrice(prices: JLPrice[], currency: string, runDate: Date): number | null {
  const active = prices.filter(
    (p) => p.currencyTypeId === currency && new Date(p.activeDate) <= runDate && runDate <= new Date(p.endDate)
  )
  return active.length ? Math.max(...active.map((p) => p.price)) : null
}

/** All currencies with an active price for a license → { EUR: 3390, USD: 3620, ... }. */
function activePriceMap(prices: JLPrice[], runDate: Date): Record<string, number> {
  const map: Record<string, number> = {}
  for (const cur of new Set(prices.map((p) => p.currencyTypeId))) {
    const v = activePrice(prices, cur, runDate)
    if (v != null) map[cur] = v
  }
  return map
}

const optionLabel = (l: JMLicense) =>
  `${l.version || 'Published'} - ${l.licenseId} - ${l.embargo > 0 ? `Embargo ${l.embargo}` : 'No Embargo'}`

/** Sort rows Journal A→Z, then License Value, then PKID — same order used for the
 *  JournalFinder sheet so the two line up. Renumbers "No" per journal afterwards. */
function sortAndRenumber(rows: any[]): any[] {
  rows.sort(
    (a, b) =>
      String(a.Journal).localeCompare(String(b.Journal)) ||
      String(a['License Value']).localeCompare(String(b['License Value'])) ||
      String(a.PKID).localeCompare(String(b.PKID), undefined, { numeric: true })
  )
  let n = 0
  let prev = ''
  for (const r of rows) {
    if (r.Journal !== prev) {
      n++
      prev = r.Journal
    }
    r.No = n
  }
  return rows
}

test('Journal Manager price audit — pull JM prices into the prices.xlsx', async ({ page }) => {
  test.setTimeout(30 * 60 * 1000)

  const config = envConfig.getConfig()
  const profile = config.api.profileId || 'unknown'
  const apiBase = config.api.baseUrl
  const origin = new URL(config.baseUrl).origin
  const runDate = new Date()

  // Same date-stamped folder the JournalFinder audit uses, so both land in one prices.xlsx.
  const outDir = auditOutputDir(profile)
  fs.mkdirSync(outDir, { recursive: true })
  const xlsxPath = path.join(outDir, 'prices.xlsx')
  console.log(`Profile: ${profile}  |  API: ${apiBase}  |  Target xlsx: ${xlsxPath}`)

  // --- 1. Login & capture Bearer token ---
  let authHeader = ''
  let resolveAuth!: () => void
  const authReady = new Promise<void>((r) => (resolveAuth = r))
  page.on('request', (req) => {
    const h = req.headers()
    if (req.url().startsWith(apiBase) && h['authorization'] && !authHeader) {
      authHeader = h['authorization']
      resolveAuth()
    }
  })

  const loginPage = new LoginPage(page)
  await loginPage.navigate()
  await loginPage.loginWithDefaultCredentials()
  await page.waitForLoadState('networkidle').catch(() => {})
  try {
    const accept = page.getByRole('button', { name: /accept all/i })
    if (await accept.isVisible({ timeout: 4000 })) await accept.click()
  } catch {}

  // Navigating to /app/journals fires JournalOverview with the Authorization header.
  await page.goto(`${origin}/app/journals`, { waitUntil: 'commit' }).catch(() => {})
  await Promise.race([authReady, page.waitForTimeout(20000)])
  if (!authHeader) throw new Error('Could not capture Authorization token from Journal Manager requests')
  console.log(`Captured auth: ${authHeader.substring(0, 24)}...`)

  const headers = { 'Content-Type': 'application/json', Authorization: authHeader }

  // --- 2. Journal overview ---
  const overviewRes = await page.request.get(
    `${apiBase}/Core/JournalManagement/JournalOverview/${profile}`,
    { headers, timeout: REQUEST_TIMEOUT }
  )
  expect(overviewRes.status(), 'JournalOverview should return 200').toBe(200)
  const overview: Array<{ productId: string; issn: string; eissn: string; name: string }> = await overviewRes.json()
  console.log(`Journals in overview: ${overview.length}`)

  // --- 3. Per-journal detail ---
  // The detail endpoint keys on the journal's primary identifier, which varies:
  // for most it's the print ISSN, but for some it's the productId or the eISSN.
  // Try each candidate until one resolves, and report which key was used.
  const journals: JMJournalDetail[] = []
  const keyUsage: Record<string, number> = {}
  const notFound: string[] = []
  let done = 0
  for (const j of overview) {
    const candidates = [...new Set([j.productId, j.issn, j.eissn].filter(Boolean))]
    if (candidates.length === 0) {
      notFound.push(`${j.name} (no identifier)`)
      continue
    }

    let detail: JMJournalDetail | null = null
    let usedKey = ''
    for (const key of candidates) {
      const res = await page.request.get(
        `${apiBase}/Core/JournalManagement/Journal/${profile}/${encodeURIComponent(key)}`,
        { headers, timeout: REQUEST_TIMEOUT }
      )
      if (res.status() === 200) {
        detail = await res.json()
        usedKey = key === j.productId ? 'productId' : key === j.issn ? 'issn' : 'eissn'
        break
      }
    }

    if (!detail) {
      notFound.push(`${j.name} [${candidates.join(', ')}]`)
      continue
    }
    keyUsage[usedKey] = (keyUsage[usedKey] || 0) + 1
    journals.push(detail)
    done++
    process.stdout.write(`\rFetched detail: ${done}/${overview.length}`)
  }
  console.log('')
  console.log(`Detail key used: ${JSON.stringify(keyUsage)}`)
  if (notFound.length) {
    console.log(`⚠️  ${notFound.length} journal(s) had no resolvable detail:`)
    notFound.forEach((n) => console.log(`   - ${n}`))
  }

  // --- 4a. Compute the active-price map per license, then build rows ---
  // Currencies are dynamic (EUR/USD/CHF/GBP…): a "List Price <CUR>" column is
  // emitted for every currency that appears across the profile's licenses.
  const enriched = journals.map((j) => ({
    ...j,
    licenses: (j.licenses ?? []).map((l) => ({
      ...l,
      prices: activePriceMap(l.journalLicensePrices ?? [], runDate),
    })),
  }))
  const currencyCols = [...new Set(enriched.flatMap((j) => j.licenses.flatMap((l) => Object.keys(l.prices))))].sort()
  console.log(`Currencies present: ${currencyCols.join(', ')}`)

  const rows = enriched.flatMap((j, jIdx) =>
    j.licenses.map((l) => {
      const row: Record<string, any> = {
        'No': jIdx + 1,
        'Journal': j.name,
        'eISSN': j.eissn,
        'ISSN': j.issn,
        'OA Type': j.openAccessStatus,
        'Option': optionLabel(l),
        'License Value': l.licenseId,
        'Option data-price': '', // JournalFinder-only column
      }
      for (const c of currencyCols) row[`List Price ${c}`] = l.prices[c] ?? ''
      row['PKID'] = l.journalLicenseId // == JournalFinder data-pkid (the join key)
      row['Option ID'] = l.publishingOptionAgreementId
      row['Compliant'] = '' // JournalFinder-only column
      row['Screenshot'] = '' // JournalFinder-only column
      return row
    })
  )
  sortAndRenumber(rows)

  // --- 4b. JSON FIRST (keeps every tranche so price selection is auditable) ---
  // Written before the xlsx so a locked prices.xlsx never costs us the fetched data.
  const jsonPayload = {
    profile,
    url: `${apiBase}/Core/JournalManagement/JournalOverview/${profile}`,
    capturedAt: runDate.toISOString(),
    journalCount: enriched.length,
    licenseCount: rows.length,
    currencies: currencyCols,
    journals: enriched.map((j) => ({
      id: j.id,
      name: j.name,
      issn: j.issn,
      eissn: j.eissn,
      openAccessStatus: j.openAccessStatus,
      isActive: j.isActive,
      licenses: j.licenses.map((l) => ({
        journalLicenseId: l.journalLicenseId,
        licenseId: l.licenseId,
        version: l.version,
        embargo: l.embargo,
        publishingOptionAgreementId: l.publishingOptionAgreementId,
        hiddenFromAuthors: l.hiddenFromAuthors,
        prices: l.prices, // active price per currency, e.g. { EUR: 3390, USD: 3620 }
        journalLicensePrices: l.journalLicensePrices ?? [],
      })),
    })),
  }
  fs.writeFileSync(path.join(outDir, 'journalmanager-prices.json'), JSON.stringify(jsonPayload, null, 2), 'utf-8')

  // --- 4c. Append the sheet into prices.xlsx; fall back if it's open/locked ---
  let excelTarget = xlsxPath
  try {
    upsertExcelSheet(xlsxPath, 'Journal Manager Prices', rows)
  } catch (err: any) {
    if (String(err?.message || err).includes('EBUSY') || String(err?.code) === 'EBUSY') {
      excelTarget = path.join(outDir, 'journalmanager-prices.xlsx')
      writeExcelFile(rows, excelTarget, 'Journal Manager Prices')
      console.log(
        `\n⚠️  prices.xlsx is locked (open in Excel / OneDrive sync). Wrote a standalone` +
          `\n    ${excelTarget} instead. Close prices.xlsx and re-run to merge the sheet in.`
      )
    } else {
      throw err
    }
  }

  // --- 5. Summary ---
  console.log('\n' + '─'.repeat(80))
  console.log(`✅ Journals : ${journals.length}`)
  console.log(`✅ Licenses : ${rows.length} (rows written)`)
  console.log(`📊 Excel    : ${excelTarget}  (sheet "Journal Manager Prices")`)
  console.log(`📄 JSON     : ${path.join(outDir, 'journalmanager-prices.json')}`)

  // Auto-refresh the Comparison sheet once both audits' JSONs exist in this folder.
  const cmp = buildPriceComparison(outDir)
  if (cmp.built) {
    console.log(`🔗 Comparison  : refreshed → ${JSON.stringify(cmp.counts)}`)
  } else {
    console.log(`🔗 Comparison  : skipped (${cmp.reason}) — run journalFinderPriceAudit, then re-run this`)
  }

  // Capture JM evidence NOW (reusing this logged-in session) when the comparison
  // found real mismatches — or when JM_EVIDENCE_SAMPLE=N is set (dry run). This is
  // the "fully automatic" path: run JF then JM, and any discrepancy is proven in the
  // same run. Set JM_SKIP_EVIDENCE=1 to stop before touching prod edit mode.
  const sample = parseInt(process.env.JM_EVIDENCE_SAMPLE || '0', 10)
  const mismatches = cmp.counts?.['Not Equal'] ?? 0
  const wantEvidence = sample > 0 || (cmp.built && mismatches > 0)
  if (wantEvidence && process.env.JM_SKIP_EVIDENCE === '1') {
    console.log(`🖼️  Evidence   : ${mismatches} mismatch row(s) — skipped (JM_SKIP_EVIDENCE=1)`)
  } else if (wantEvidence) {
    console.log(
      sample > 0
        ? `🖼️  Evidence   : DRY RUN sample=${sample} — capturing…`
        : `🖼️  Evidence   : ${mismatches} mismatch row(s) found — capturing JM proof…`
    )
    const ev = await captureMismatchEvidence(page, outDir, runDate, { sample })
    console.log(`🖼️  Evidence   : captured ${ev.captured}/${ev.targets}, Mismatches sheet ${ev.mismatchRows} row(s)`)
  }
  console.log('─'.repeat(80))
})
