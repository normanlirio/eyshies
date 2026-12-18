/**
 * journalManagerMismatchEvidence.spec.ts  (tools — NOT in the CI matrix)
 *
 * Manually capture Journal Manager Price-modal evidence for price discrepancies.
 * This ALSO runs automatically at the end of journalManagerPriceAudit whenever the
 * comparison finds mismatches — so you normally don't need this. Use it to:
 *   - re-capture evidence without re-pulling the audits, or
 *   - dry-run the flow on N priced licenses even with 0 mismatches: JM_EVIDENCE_SAMPLE=3
 *
 * ⚠️ Enters EDIT MODE on production — strictly open + Cancel, never Save.
 * Shared logic lives in src/utils/mismatchEvidence.ts.
 *
 * Run:
 *   ENVIRONMENT=prod PROD_BASE_URL=https://thieme.chronoshub.io/ PROD_API_PROFILE_ID=thieme \
 *   npx playwright test tests/tools/journalManagerMismatchEvidence.spec.ts --project=chromium --headed --reporter=line
 */

import { test } from '@playwright/test'
import { LoginPage } from '../../src/pages/LoginPage'
import { resolveAuditDir } from '../../src/utils/priceComparison'
import { captureMismatchEvidence } from '../../src/utils/mismatchEvidence'

test('Journal Manager mismatch evidence — screenshot the Price modal', async ({ page }) => {
  test.setTimeout(45 * 60 * 1000)
  const dir = resolveAuditDir()
  const sample = parseInt(process.env.JM_EVIDENCE_SAMPLE || '0', 10)
  console.log(`Audit folder: ${dir}${sample ? `  |  DRY RUN sample=${sample}` : ''}`)

  // Needs a logged-in session to reach Journal Manager.
  const loginPage = new LoginPage(page)
  await loginPage.navigate()
  await loginPage.loginWithDefaultCredentials()
  await page.waitForLoadState('networkidle').catch(() => {})

  const res = await captureMismatchEvidence(page, dir, new Date(), { sample })

  console.log('\n' + '─'.repeat(80))
  if (res.reason) console.log(`⚠️  ${res.reason}`)
  console.log(`✅ Captured         : ${res.captured}/${res.targets}`)
  console.log(`📊 Mismatches sheet : ${res.mismatchRows} row(s)${res.mismatchRows ? '' : ' (none)'}`)
  console.log('─'.repeat(80))
})
