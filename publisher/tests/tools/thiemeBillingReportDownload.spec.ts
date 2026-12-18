/**
 * thiemeBillingReportDownload.spec.ts  (tools — NOT in the CI matrix)  — COL-433
 *
 * Two modes (chosen by BILLING_SAMPLES):
 *   • PIPELINE (default, samples=1): retry until a valid report downloads, save it to
 *     src/data/files/billing/Billing Report.xlsx for the data audit to consume.
 *   • MONITOR (BILLING_SAMPLES=N): download the export N times, measure the first-try
 *     corruption RATE, capture each corrupt file to output/ as evidence, and FAIL if any
 *     came back corrupt — the real COL-433 regression test (Expected corruption rate = 0).
 *
 * Run:
 *   # fetch a fresh valid report for the audit
 *   ENVIRONMENT=prod npx playwright test tests/tools/thiemeBillingReportDownload.spec.ts --project=chromium --reporter=line
 *   # reliability monitor (reproduce + quantify COL-433)
 *   ENVIRONMENT=prod BILLING_SAMPLES=10 npx playwright test tests/tools/thiemeBillingReportDownload.spec.ts --project=chromium --reporter=line
 */

import { test, expect } from '@playwright/test'
import { envConfig } from '../../src/config/environment.config'
import { LoginPage } from '../../src/pages/LoginPage'
import { downloadBillingReport } from '../../src/utils/billingReportDownload'
import { outputDir } from '../../src/utils/paths'

test('Thieme billing report download + integrity (COL-433)', async ({ page }) => {
  test.setTimeout(30 * 60 * 1000)

  const origin = new URL(envConfig.getConfig().baseUrl).origin
  const samples = parseInt(process.env.BILLING_SAMPLES || '1', 10) || 1
  const maxAttempts = parseInt(process.env.BILLING_MAX_ATTEMPTS || '5', 10) || 5
  const stamp = new Date().toISOString().slice(0, 10)
  const evidenceDir = outputDir('billing-report-download', stamp)

  // Cookie session authorises the export endpoint (same host as the app).
  const loginPage = new LoginPage(page)
  await loginPage.navigate()
  await loginPage.loginWithDefaultCredentials()
  await page.waitForLoadState('networkidle').catch(() => {})
  try {
    const accept = page.getByRole('button', { name: /accept all/i })
    if (await accept.isVisible({ timeout: 4000 })) await accept.click()
  } catch {}

  const r = await downloadBillingReport(page, origin, { samples, maxAttempts, evidenceDir })

  console.log('\n' + '─'.repeat(64))
  console.log(`COL-433 (${r.mode} mode): ${r.ok ? 'got a valid report' : 'FAILED to get a valid report'}`)
  if (r.mode === 'monitor') {
    const rate = ((r.corruptCount ?? 0) / (r.samples ?? 1) * 100).toFixed(1)
    console.log(`  downloads               : ${r.samples}`)
    console.log(`  corrupt                 : ${r.corruptCount}  (${rate}% corruption rate)`)
    for (const f of r.failures ?? []) {
      console.log(`    #${f.index}: ${f.reason} — ${f.bytes}B, HTTP ${f.status} ${f.contentType}${f.evidencePath ? ` → ${f.evidencePath}` : ''}`)
    }
  } else {
    console.log(`  attempts to first valid : ${r.attempts}`)
  }
  console.log(`  rows                    : ${r.rows ?? '-'}`)
  console.log(`  saved                   : ${r.savedPath ?? '(not saved)'}`)
  console.log('─'.repeat(64))

  // Must obtain a valid report either way.
  expect(r.ok, `Could not obtain a valid billing report: ${r.lastReason}`).toBe(true)

  if (r.mode === 'monitor') {
    // COL-433 regression: Expected behavior is "opens without any error pop-ups" → 0 corrupt.
    expect(r.corruptCount, `COL-433 reproduced: ${r.corruptCount}/${r.samples} downloads were corrupt (evidence in ${evidenceDir})`).toBe(0)
  } else if ((r.attempts ?? 1) > 1) {
    console.log(`⚠️  COL-433: needed ${r.attempts} attempts to get a valid file (intermittent corruption).`)
  }
})
