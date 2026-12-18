/**
 * COL-645 — Compare counts article-list [new] vs actionlist [old].  (tools — NOT in the CI matrix)
 *
 * Runs against whatever ENVIRONMENT is set. For the ticket, run per prod customer (IWAP +
 * institutions lancaster/fnr/tampere/tcu/wits) by switching the env, e.g.:
 *   cross-env ENVIRONMENT=prod PROD_API_PROFILE_ID=iwa PROD_BASE_URL=https://iwap.chronoshub.io/ \
 *     playwright test tests/tools/invoiceListOldVsNew.spec.ts
 *
 * Writes a full report (per-category onlyOld/onlyNew manuscript lists) to test-results/.
 */
import { test } from '../../src/fixtures/base.fixture'
import { Logger } from '../../src/utils/logger'
import { fetchOldActionList, fetchNewInvoiceList, reconcile, summarize, writeReportExcel } from '../../src/utils/invoiceReconcile'
import { envConfig } from '../../src/config/environment.config'
import * as fs from 'fs'
import * as path from 'path'

test.describe('COL-645 — Invoice List [new] vs Action List [old]', () => {
  test.beforeEach(async ({ dashboardPage }) => {
    await dashboardPage.navigateWithAuth()
    // Home-page shape varies by tenant; the reconcile navigates directly to /actionlist and
    // /app/invoice-list, so a home-check quirk shouldn't fail the run.
    await dashboardPage.verifyHomePageLoaded().catch((e) =>
      Logger.warn(`Home page check skipped: ${(e as Error).message.split('\n')[0]}`),
    )
  })

  test('Reconcile invoice sets and list articles in one and not the other', async ({ page }) => {
    test.setTimeout(1800000) // 30 min — two full data pulls + diff

    const oldRows = await fetchOldActionList(page)
    const newRows = await fetchNewInvoiceList(page)

    const report = reconcile(oldRows, newRows)
    Logger.info('\n' + summarize(report))

    // Excel report (Summary + Discrepancies + Moved) — same shape as the article-list audit.
    writeReportExcel(report)

    // Raw JSON alongside the xlsx (in downloadedFiles — NOT test-results, which Playwright wipes each run).
    const profile = envConfig.getConfig().api.profileId || 'env'
    const outDir = path.join(process.cwd(), 'src', 'data', 'downloadedFiles')
    fs.mkdirSync(outDir, { recursive: true })
    const outFile = path.join(outDir, `col645-${profile}.json`)
    fs.writeFileSync(outFile, JSON.stringify(report, null, 2), 'utf8')
    Logger.info(`COL-645 JSON written: ${outFile}`)
  })
})
