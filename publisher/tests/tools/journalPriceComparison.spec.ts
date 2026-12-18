/**
 * journalPriceComparison.spec.ts  (tools — NOT in the CI matrix)
 *
 * Manual / offline re-run of the JournalFinder-vs-Journal-Manager price comparison.
 * The comparison ALSO runs automatically at the end of journalFinderPriceAudit and
 * journalManagerPriceAudit (whichever finishes second), so you normally don't need
 * this. Use it to regenerate the "Comparison" sheet without re-hitting prod — e.g.
 * after hand-editing a JSON, or to target an older folder via AUDIT_DIR=<path>.
 *
 * Pure offline join of the two saved JSONs — NO login. All logic lives in
 * src/utils/priceComparison.ts (shared with the two audits).
 *
 *   npx playwright test tests/tools/journalPriceComparison.spec.ts --project=chromium --reporter=line
 *   AUDIT_DIR=output/journalfinder/thieme-2026-07-07 npx playwright test tests/tools/journalPriceComparison.spec.ts ...
 */

import { test, expect } from '@playwright/test'
import { buildPriceComparison, resolveAuditDir } from '../../src/utils/priceComparison'

test('Price comparison — JournalFinder vs Journal Manager', async () => {
  const dir = resolveAuditDir()
  console.log(`Audit folder: ${dir}`)

  const res = buildPriceComparison(dir)
  if (!res.built) throw new Error(res.reason)

  const c = res.counts!
  console.log('\n' + '─'.repeat(80))
  console.log(`✅ Equal       : ${c.Equal}`)
  console.log(`❌ Not Equal   : ${c['Not Equal']}`)
  console.log(`➖ No price     : ${c['No price']}`)
  console.log(`⚠️  No JM match : ${c['No JM match']}`)
  console.log(`📊 Excel       : ${res.excelTarget}  (sheet "Comparison")`)
  if (res.mismatches?.length) {
    console.log('\nMismatches:')
    for (const r of res.mismatches.slice(0, 30)) {
      console.log(
        `   ${r['JournalFinder Title']} | ${r.License} | ${r.Currency}: JF=${r['JournalFinder Price']} vs JM=${r['Journal Manager Price']}`
      )
    }
    if (res.mismatches.length > 30) console.log(`   … and ${res.mismatches.length - 30} more`)
  }
  console.log('─'.repeat(80))

  expect(res.rowCount, 'comparison produced rows').toBeGreaterThan(0)
})
