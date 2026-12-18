/**
 * thiemeBillingReportAudit.spec.ts  (tools — NOT in the CI matrix)
 *
 * Data-integrity audit of the Thieme Billing Report Excel (COL-434). Pure spreadsheet
 * analysis — no login/prod. Reads the newest .xlsx dropped in src/data/files/billing/
 * and writes output/billing-report-audit/<date>/billing-report-audit.xlsx.
 *
 * Rules (confirmed with Romy): COL-432 totals + account, COL-410 duplicate discount,
 * COL-428 discount-amount consistency. See src/utils/billingReportAudit.ts for the
 * COL-428 detection ceiling (no external source of truth for the intended discount).
 *
 * Run:
 *   npx playwright test tests/tools/thiemeBillingReportAudit.spec.ts --project=chromium --reporter=line
 * Env:
 *   BILLING_REPORT="C:/…/report.xlsx"   override the report path (else newest in billing/)
 */

import { test } from '@playwright/test'
import { resolveBillingReport, auditBillingReport, writeAuditWorkbook } from '../../src/utils/billingReportAudit'
import { outputDir } from '../../src/utils/paths'

test('Thieme billing report audit — data-integrity rules (COL-434)', async () => {
  const reportPath = resolveBillingReport(process.env.BILLING_REPORT)
  console.log(`Billing report: ${reportPath}`)

  const outcome = auditBillingReport(reportPath)

  const stamp = new Date().toISOString().slice(0, 10)
  const outDir = outputDir('billing-report-audit', stamp)
  writeAuditWorkbook(outDir, outcome)
})
