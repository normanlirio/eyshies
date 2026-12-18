/**
 * billingVsInvoiceList.spec.ts  (tools — NOT in the CI matrix)
 *
 * Downloads the Thieme Billing Report, fetches the new Invoice List (all statuses), and reports
 * any field that disagrees between the two for the same invoice (payment method, status, total).
 * Answers Romy's "same information for the same article status?" check; catches DND-647-class issues.
 *
 * Run (Thieme only — the billing report is Thieme-specific):
 *   npx cross-env ENVIRONMENT=preprod npx playwright test tests/tools/billingVsInvoiceList.spec.ts --project=chromium --reporter=line
 */
import { test } from '../../src/fixtures/base.fixture';
import { envConfig } from '../../src/config/environment.config';
import { downloadBillingReport } from '../../src/utils/billingReportDownload';
import { loadBillingInvoiceRows, fetchAllInvoiceListItems, reconcile, writeReport } from '../../src/utils/billingVsInvoiceList';
import { outputDir } from '../../src/utils/paths';
import { Logger } from '../../src/utils/logger';

test('Billing report vs Invoice List — field consistency', async ({ dashboardPage, page }) => {
  test.setTimeout(10 * 60 * 1000)
  await dashboardPage.navigateWithAuth()
  const origin = new URL(envConfig.getConfig().baseUrl).origin

  const dl = await downloadBillingReport(page, origin)
  if (!dl.ok || !dl.savedPath) throw new Error(`Billing report download failed: ${dl.lastReason}`)
  const billingRows = loadBillingInvoiceRows(dl.savedPath)
  Logger.info(`Billing report: ${billingRows.length} invoice row(s) with an Invoice Ref`)

  const items = await fetchAllInvoiceListItems(page)
  Logger.info(`Invoice List: ${items.length} invoice(s) fetched`)
  // Guard: an empty fetch (e.g. stale auth → 401) would produce a misleading "everything missing"
  // report. Fail loudly instead of writing a bad file someone might act on.
  if (items.length === 0) throw new Error('Invoice-list fetch returned 0 invoices — likely stale auth; re-run save-auth and retry')

  const result = reconcile(billingRows, items)
  const stamp = new Date().toISOString().slice(0, 10)
  const out = writeReport(outputDir('billing-vs-invoicelist', stamp), result)

  const byField: Record<string, number> = {}
  for (const d of result.discrepancies) byField[d.field] = (byField[d.field] || 0) + 1
  Logger.info(`RESULT: matched=${result.matched} discrepancies=${result.discrepancies.length} ${JSON.stringify(byField)} missingFromInvoiceList=${result.missingFromInvoiceList.length}`)

  const pairCount = (field: string) => {
    const m: Record<string, number> = {}
    for (const d of result.discrepancies.filter((x) => x.field === field)) m[`${d.billing} → ${d.invoiceList}`] = (m[`${d.billing} → ${d.invoiceList}`] || 0) + 1
    return m
  }
  Logger.info(`Payment-method diff pairs (billing → list): ${JSON.stringify(pairCount('Payment Method'))}`)
  Logger.info(`Payment-status diff pairs: ${JSON.stringify(pairCount('Payment Status'))}`)
  Logger.info(`Report: ${out}`)
})
