/**
 * journalFinderPriceAudit.spec.ts  (tools — NOT in the CI matrix)
 *
 * Captures every journal + publishing option + List Price shown in the LEGACY
 * JournalFinder (journalfinder.chronoshub.io) for a given profile, as evidence
 * for validating against Journal Manager.
 *
 * For each (journal, option):
 *   - selects the option in the license dropdown (unhides its List Price)
 *   - screenshots the journal card
 *   - records the option's data-price + displayed EUR/USD List Price
 *
 * Outputs (under publisher/output/journalfinder/<profile>-<YYYY-MM-DD>/):
 *   - screenshots/NNN_<Journal>__<Option>.png   (one per option — the evidence)
 *   - prices.json                                (machine-readable, drives the JM diff later)
 *   - prices.xlsx                                (one row per option, human evidence log)
 *
 * JournalFinder has no login of its own but shares the .chronoshub.io session,
 * so we log into <profile>.chronoshub.io first, then hit JournalFinder in the
 * same browser context.
 *
 * Run (prod / thieme — no .env edits needed):
 *   ENVIRONMENT=prod \
 *   PROD_BASE_URL=https://thieme.chronoshub.io/ \
 *   PROD_API_PROFILE_ID=thieme \
 *   npx playwright test tests/tools/journalFinderPriceAudit.spec.ts --project=chromium --headed --reporter=line
 */

import { test } from '@playwright/test'
import { envConfig } from '../../src/config/environment.config'
import { LoginPage } from '../../src/pages/LoginPage'
import { JournalFinderPage, JournalFinderJournal } from '../../src/pages/JournalFinderPage'
import { writeExcelFile, upsertExcelSheet } from '../../src/utils/excelUtils'
import { auditOutputDir, buildPriceComparison } from '../../src/utils/priceComparison'
import * as fs from 'fs'
import * as path from 'path'

const slug = (s: string) =>
  (s || 'na')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'na'

/** Stable identity key for a journal (independent of scrape order). */
const journalKey = (j: { eISSN: string; issn: string; title: string }) =>
  j.eISSN || j.issn || slug(j.title)

/** Stable identity key for an option within its journal (pkid is a global DB id). */
const optionKey = (o: { pkid: string; index: number }) => o.pkid || `opt${o.index + 1}`

/**
 * Global resume key for an option. pkid is a globally-unique DB id, so we key on
 * it directly — NOT nested under the journal, because sibling journals can share
 * an eISSN (e.g. "Endoscopy" & "Endoscopy E-Videos" both = 1438-8812), which
 * would collide a journal-keyed map. Empty-pkid options fall back to a composite.
 */
const recordKey = (
  j: { eISSN: string; issn: string; title: string },
  o: { pkid: string; index: number }
) => o.pkid || `${journalKey(j)}#opt${o.index + 1}`

/** Signature of the price-bearing fields — changes here mean the on-disk shot is stale. */
const optionSig = (o: { value: string; dataPrice: string; listPrice: Record<string, string> }) =>
  `${o.value}|${o.dataPrice}|${o.listPrice?.EUR ?? ''}|${o.listPrice?.USD ?? ''}`

/** Reorder-proof, human-browsable screenshot filename (no positional prefix). */
const screenshotFile = (
  j: { title: string },
  o: { pkid: string; index: number; value: string; label: string }
) => `${slug(j.title)}__${optionKey(o)}_${slug(o.value || o.label)}.png`

/** Sort rows Journal A→Z, then License Value, then PKID (same order as the Journal
 *  Manager sheet so the two align). Renumbers "No" per journal afterwards. */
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

test('JournalFinder price audit — capture journals, licenses & List Prices', async ({ page }) => {
  test.setTimeout(90 * 60 * 1000)

  const profile = envConfig.getConfig().api.profileId || 'unknown'
  const outDir = auditOutputDir(profile)
  const shotDir = path.join(outDir, 'screenshots')
  fs.mkdirSync(shotDir, { recursive: true })
  console.log(`Profile: ${profile}  |  Output: ${outDir}`)

  // --- 1. Login to <profile>.chronoshub.io ---
  const loginPage = new LoginPage(page)
  await loginPage.navigate()
  await loginPage.loginWithDefaultCredentials()
  await page.waitForLoadState('networkidle').catch(() => {})
  try {
    const accept = page.getByRole('button', { name: /accept all/i })
    if (await accept.isVisible({ timeout: 4000 })) await accept.click()
  } catch {}
  console.log(`Logged in — ${page.url()}`)

  // --- 2. Open JournalFinder in the same context & scrape ---
  const jf = new JournalFinderPage(page)
  await jf.navigate()
  await jf.waitForJournals()
  const journalCount = await jf.journalCount()
  let journals: JournalFinderJournal[] = await jf.scrapeAllJournals()

  // Optional smoke-test cap: JF_LIMIT=2 processes only the first 2 journals.
  const limit = parseInt(process.env.JF_LIMIT || '0', 10)
  if (limit > 0) {
    journals = journals.slice(0, limit)
    console.log(`⚠️  JF_LIMIT=${limit} — processing only the first ${journals.length} journals`)
  }

  const optionTotal = journals.reduce((n, j) => n + j.options.length, 0)
  console.log(`Scraped ${journals.length} journals (DOM count ${journalCount}), ${optionTotal} options total`)

  // --- 3. Reconcile against prior record, then capture only what's needed ---
  // Resume is keyed on IDENTITY (eISSN → pkid), not scrape position, so it stays
  // correct even if JournalFinder returns journals in a different order. For each
  // live option we decide capture-vs-skip by comparing to the prior prices.json:
  //   • not in record            → NEW      → capture
  //   • price/license changed     → CHANGED  → capture (on-disk shot is stale)
  //   • matches but shot missing   → capture the gap
  //   • matches + shot on disk     → SKIP (reuse)
  // JF_FORCE=1 recaptures everything.
  const force = process.env.JF_FORCE === '1'
  const jsonPath = path.join(outDir, 'prices.json')

  // Load prior record → Map<pkid, {sig, screenshot}> keyed GLOBALLY (see recordKey).
  const record = new Map<string, { sig: string; screenshot?: string }>()
  if (!force && fs.existsSync(jsonPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'))
      for (const j of prev.journals ?? [])
        for (const o of j.options ?? [])
          record.set(recordKey(j, o), { sig: optionSig(o), screenshot: o.screenshot })
      console.log(`Loaded prior record: ${record.size} options`)
    } catch {
      console.log('⚠️  Could not parse prior prices.json — treating as a fresh run')
    }
  }

  let captured = 0
  let skipped = 0
  let failed = 0
  let newCount = 0
  let changedCount = 0
  let missingShotCount = 0

  for (const journal of journals) {
    for (const option of journal.options) {
      const file = screenshotFile(journal, option)
      const rel = `screenshots/${file}`
      const fileExists = fs.existsSync(path.join(shotDir, file))
      const recOpt = record.get(recordKey(journal, option))
      const sig = optionSig(option)

      let reason: '' | 'new' | 'changed' | 'missing-shot' = ''
      if (force) reason = 'changed'
      else if (!recOpt) reason = 'new'
      else if (recOpt.sig !== sig) reason = 'changed'
      else if (!fileExists) reason = 'missing-shot'

      if (!reason) {
        option.screenshot = rel // fully matches + shot present → reuse
        skipped++
        continue
      }
      if (reason === 'new') newCount++
      else if (reason === 'changed') changedCount++
      else missingShotCount++

      const ok = await jf.selectOptionAndScreenshot(journal.index, option, path.join(shotDir, file))
      if (ok) {
        option.screenshot = rel
        captured++
      } else {
        failed++
        console.log(`  ⚠️  screenshot failed: ${journal.title} / ${option.label}`)
      }
    }
    process.stdout.write(
      `\rProgress: journal ${journal.index + 1}/${journals.length}  |  ${captured} captured (${newCount} new, ${changedCount} changed, ${missingShotCount} missing), ${skipped} skipped, ${failed} failed`
    )
  }
  console.log('')

  // Integrity: flag on-disk screenshots no longer referenced by the current data (stale/orphaned).
  const referenced = new Set(
    journals.flatMap((j) => j.options.map((o) => o.screenshot).filter(Boolean).map((s) => path.basename(s as string)))
  )
  const onDisk = fs.existsSync(shotDir) ? fs.readdirSync(shotDir).filter((f) => f.endsWith('.png')) : []
  const orphans = onDisk.filter((f) => !referenced.has(f))
  if (orphans.length) {
    console.log(
      `⚠️  ${orphans.length} orphaned screenshot(s) on disk not referenced by current data (e.g. ${orphans
        .slice(0, 3)
        .join(', ')}). Delete the folder + JF_FORCE=1 for a clean rebuild if licenses were removed.`
    )
  }

  // --- 4a. Write JSON ---
  const jsonPayload = {
    profile,
    url: `https://journalfinder.chronoshub.io/?profile=${profile}`,
    capturedAt: new Date().toISOString(),
    journalCount: journals.length,
    optionCount: optionTotal,
    screenshotsCaptured: captured,
    screenshotsNew: newCount,
    screenshotsChanged: changedCount,
    screenshotsMissingRecaptured: missingShotCount,
    screenshotsSkipped: skipped,
    screenshotsFailed: failed,
    orphanedScreenshots: orphans.length,
    journals,
  }
  fs.writeFileSync(path.join(outDir, 'prices.json'), JSON.stringify(jsonPayload, null, 2), 'utf-8')

  // --- 4b. Write Excel (one row per option) ---
  // Currencies are dynamic: a "List Price <CUR>" column per currency JournalFinder
  // displays across all options (EUR/USD/CHF…).
  const currencyCols = [...new Set(journals.flatMap((j) => j.options.flatMap((o) => Object.keys(o.listPrice ?? {}))))].sort()
  const rows = journals.flatMap((j) =>
    j.options.map((o) => {
      const row: Record<string, any> = {
        'No': j.index + 1,
        'Journal': j.title,
        'eISSN': j.eISSN,
        'ISSN': j.issn,
        'OA Type': j.oaType,
        'Option': o.label,
        'License Value': o.value,
        'Option data-price': o.dataPrice,
      }
      for (const c of currencyCols) row[`List Price ${c}`] = o.listPrice[c] ?? ''
      row['PKID'] = o.pkid
      row['Option ID'] = o.optionId
      row['Compliant'] = o.compliant
      row['Screenshot'] = o.screenshot ?? ''
      return row
    })
  )
  sortAndRenumber(rows)

  // upsert (not overwrite) so a re-run doesn't wipe the "Journal Manager Prices" sheet.
  const xlsxPath = path.join(outDir, 'prices.xlsx')
  try {
    upsertExcelSheet(xlsxPath, 'JournalFinder Prices', rows)
  } catch (err: any) {
    if (String(err?.message || err).includes('EBUSY') || String(err?.code) === 'EBUSY') {
      const fallback = path.join(outDir, 'journalfinder-prices.xlsx')
      writeExcelFile(rows, fallback, 'JournalFinder Prices')
      console.log(
        `\n⚠️  prices.xlsx is locked (open in Excel / OneDrive sync). Wrote a standalone` +
          `\n    ${fallback} instead. Close prices.xlsx and re-run to merge the sheet in.`
      )
    } else {
      throw err
    }
  }

  // --- 5. Summary ---
  console.log('\n' + '─'.repeat(80))
  console.log(`✅ Journals : ${journals.length}`)
  console.log(`✅ Options  : ${optionTotal}`)
  console.log(
    `✅ Shots    : ${captured} captured (${newCount} new, ${changedCount} changed, ${missingShotCount} missing), ${skipped} skipped, ${failed} failed`
  )
  if (orphans.length) console.log(`⚠️  Orphaned : ${orphans.length} stale screenshot(s) on disk`)
  console.log(`📄 JSON     : ${path.join(outDir, 'prices.json')}`)
  console.log(`📊 Excel    : ${path.join(outDir, 'prices.xlsx')}`)
  console.log(`🖼️  Shots dir: ${shotDir}`)

  // Auto-refresh the Comparison sheet once both audits' JSONs exist in this folder.
  const cmp = buildPriceComparison(outDir)
  if (cmp.built) {
    console.log(`🔗 Comparison  : refreshed → ${JSON.stringify(cmp.counts)}`)
  } else {
    console.log(`🔗 Comparison  : skipped (${cmp.reason})`)
  }
  console.log('─'.repeat(80))
})
