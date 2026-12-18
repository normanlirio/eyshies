/**
 * thiemeInvoiceFormatAudit.spec.ts  (tools — NOT in the CI matrix)
 *
 * Validates every invoice PDF on thieme prod against the two known layouts, keyed off
 * each invoice's date (rule + classifier live in src/utils/invoiceFormatAudit.ts):
 *   ≤ 2026-06-30 → Format A (old: dual Georg Thieme + US address, "Invoicing Company", VAT, dual footer)
 *   ≥ 2026-07-01 → Format B (new: Thieme US only, no "Invoicing Company", Sales Tax, US footer)
 *
 * Billing report (Order Number == the PDF handler's transactionid) is read from
 *   publisher/src/data/files/billing/   ← drop your "Billing Report *.xlsx" export here.
 * That folder is git-ignored, so the report's PII (author emails, addresses, tax IDs)
 * never lands in git. The NEWEST .xlsx in the folder is used; INVOICE_REPORT= overrides.
 *
 * Output (dated): output/invoice-format-audit/<profile>-<date>/invoice-format-audit.xlsx
 *   Sheets: Summary | Discrepancies (only the wrong ones) | All Invoices  + a .json.
 * PDF cache (shared, date-independent): output/invoice-format-audit/<profile>/pdfs/
 *   so re-runs across days reuse downloads and only fetch new invoices.
 *
 * Run (full audit, prod / thieme — .env already ENVIRONMENT=prod, profile thieme):
 *   npx playwright test tests/tools/thiemeInvoiceFormatAudit.spec.ts --project=chromium --headed --reporter=line
 *
 * Env knobs:
 *   INVOICE_REPORT="C:/…/report.xlsx"   override the report path
 *   INVOICE_FORCE=1                       re-download every PDF (ignore cache)
 *   INVOICE_REFRESH=35627,35631           re-download only these orders (re-verify fixes)
 *   INVOICE_LIMIT=15                       cap number of invoices (validation runs)
 *   INVOICE_ORDERS=35619,35906             audit only these Order Numbers (validation runs)
 */

import { test } from '@playwright/test'
import { envConfig } from '../../src/config/environment.config'
import { LoginPage } from '../../src/pages/LoginPage'
import { runInvoiceFormatAudit, resolveBillingReport } from '../../src/utils/invoiceFormatAudit'
import { outputDir } from '../../src/utils/paths'
import * as path from 'path'

test('Thieme invoice format audit — validate all invoice PDFs by date', async ({ page }) => {
  test.setTimeout(90 * 60 * 1000)

  const config = envConfig.getConfig()
  const profile = config.api.profileId || 'unknown'
  const origin = new URL(config.baseUrl).origin

  const reportPath = resolveBillingReport(process.env.INVOICE_REPORT)
  console.log(`Billing report: ${reportPath}`)

  const stamp = new Date().toISOString().slice(0, 10)
  const auditRoot = outputDir('invoice-format-audit')
  const outDir = path.join(auditRoot, `${profile}-${stamp}`)
  const cacheDir = path.join(auditRoot, profile, 'pdfs') // shared across days

  // --- Login (cookie session authorizes the PDFRequestHandler.ashx downloads) ---
  const loginPage = new LoginPage(page)
  await loginPage.navigate()
  await loginPage.loginWithDefaultCredentials()
  await page.waitForLoadState('networkidle').catch(() => {})
  try {
    const accept = page.getByRole('button', { name: /accept all/i })
    if (await accept.isVisible({ timeout: 4000 })) await accept.click()
  } catch {}

  const csv = (v?: string) => (v || '').split(',').map((s) => s.trim()).filter(Boolean)
  const limit = parseInt(process.env.INVOICE_LIMIT || '0', 10) || undefined
  const onlyOrders = csv(process.env.INVOICE_ORDERS)
  const refreshOrders = csv(process.env.INVOICE_REFRESH)

  await runInvoiceFormatAudit(page, {
    reportPath,
    outDir,
    cacheDir,
    origin,
    force: process.env.INVOICE_FORCE === '1',
    refreshOrders: refreshOrders.length ? refreshOrders : undefined,
    limit,
    onlyOrders: onlyOrders.length ? onlyOrders : undefined,
  })
})
