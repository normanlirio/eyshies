/**
 * licenseDownloadMatch.spec.ts  (tools — on-demand COL-1480 report; not in the CI matrix)
 *
 * Field-based licence-download check (Option 3). For every licence-signed article, compares the
 * download-resolved agreement — `licensePublisherOptionKey` + `licenseAgreementPageId` from the
 * article-search response — against the expected agreement from Romy's per-publisher mapping, as a
 * single identity assertion on both the key and the agreement name. Fetches ALL statuses (a signed
 * article can be Accepted or Published), so it catches the misconfigured rows wherever they sit.
 *
 * Report-only: writes the Excel summary and logs mismatches / broken (null) resolutions, but does
 * not fail (the gating version belongs in the AA suite). On Thieme the expected outcome is exactly
 * one mismatch — EJPSR-2026-04-0884-CR.R1 (a misconfigured US-Fed row with a stored PDF).
 *
 * Run: ENVIRONMENT=preprod npx playwright test tests/tools/licenseDownloadMatch.spec.ts --reporter=line
 *   LICENSE_SAMPLE=200 to cap the number of articles (0/unset = all).
 */
import { test, expect } from '../../src/fixtures/base.fixture'
import { envConfig } from '../../src/config/environment.config'
import { LoginPage } from '../../src/pages/LoginPage'
import { PublicationPage } from '../../src/pages/admin/PublicationPage'
import { publisherKey, hasPublisherMap, auditLicensePairs, writeLicensePairWorkbook, LicensePairStatus } from '../../src/utils/licenseAgreementCheck'
import { outputDir } from '../../src/utils/paths'

test('license download audit — report only (COL-1480)', async ({ page }) => {
  test.setTimeout((parseInt(process.env.LICENSE_TIMEOUT_MIN || '20', 10) || 20) * 60 * 1000)
  page.setDefaultNavigationTimeout(120000)
  page.setDefaultTimeout(60000)

  const cfg = envConfig.getConfig()
  const publisher = publisherKey(cfg.api.profileId, cfg.baseUrl)
  const sample = parseInt(process.env.LICENSE_SAMPLE || '0', 10) || 0

  const lp = new LoginPage(page)
  await lp.navigate()
  await lp.dismissConsentIfPresent()
  await lp.loginWithDefaultCredentials()
  await page.locator('#loginPassword').waitFor({ state: 'detached', timeout: 60000 }).catch(() => {})

  const pub = new PublicationPage(page)
  let articles = await pub.getAllArticles() // all statuses — a signed article can be Accepted or Published
  if (sample > 0) articles = articles.slice(0, sample)
  const rows = auditLicensePairs(articles, publisher)

  const file = outputDir('col1480-license-audit', `license-audit-${envConfig.getEnvironment()}-${new Date().toISOString().slice(0, 10)}.xlsx`)
  writeLicensePairWorkbook(rows, { env: envConfig.getEnvironment(), publisher, timestamp: new Date().toISOString() }, file)

  const n = (s: LicensePairStatus) => rows.filter(r => r.status === s).length
  console.log(`\nPublisher ${publisher}${hasPublisherMap(publisher) ? '' : ' (NO MAP — every row unmapped)'} | ${rows.length} signed articles → match:${n('match')} mismatch:${n('mismatch')} null-resolved:${n('null-resolved')} unmapped:${n('unmapped')}`)
  rows.filter(r => r.status === 'mismatch').forEach(m =>
    console.log(`  MISMATCH ${m.manuscriptId}: card "${m.displayName}" expects [${m.expectedKey} / ${m.expectedAgreement}], resolves [${m.resolvedKey} / ${m.resolvedAgreement}]${m.hasStoredPdf ? ' (stored PDF → regen)' : ''}`))
  rows.filter(r => r.status === 'null-resolved').forEach(m =>
    console.log(`  BROKEN   ${m.manuscriptId}: card "${m.displayName}" resolves to nothing (key=${m.resolvedKey || 'null'}, page=${m.resolvedPage || 'null'})`))
  console.log(`Excel: ${file}`)

  expect(rows.length, 'no licence-signed articles found').toBeGreaterThan(0) // report-only: does not gate on mismatch
})
