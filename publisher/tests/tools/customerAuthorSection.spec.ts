/**
 * customerAuthorSection.spec.ts  (tools — NOT in the CI matrix)  — COL-439 / COL-403
 *
 * Verifies the Customer/Author address section on invoice PDFs, on Thieme production:
 *   • $0 (agreement/waiver) invoices now SHOW the Customer/Author section  (the COL-403 fix)
 *   • paid invoices still show BOTH "Invoice to" and "Customer/Author"     (regression)
 *   • address blocks format cleanly (no dangling comma from a missing field)
 *
 * NOT covered here (manual visual pass): right-hand-side placement / "no layout change" —
 * text extraction gives content, not position. Karger is a different tenant → check on Karger env.
 *
 * Run (prod only — the fix is only observable on prod; $0 invoices render on the fly):
 *   npx cross-env ENVIRONMENT=prod npx playwright test tests/tools/customerAuthorSection.spec.ts --project=chromium --reporter=line
 */
import { test } from '../../src/fixtures/base.fixture';

test.describe('Customer/Author section on invoice PDFs (COL-403 / COL-439)', () => {
  test('$0 invoices show Customer/Author; paid keep both blocks; addresses clean', async ({ dashboardPage, invoiceListPage }) => {
    test.setTimeout(12 * 60 * 1000)

    // get — land on the Payment-completed tab (holds the finalised $0 and paid invoices)
    await dashboardPage.navigateWithAuth()
    await dashboardPage.verifyHomePageLoaded()
    await invoiceListPage.navigateWithAuth()
    const completed = await invoiceListPage.selectTab('PaymentCompleted')

    // act — download a sample of $0 + paid invoices via each card's own link, read the PDF text
    const evidence = await invoiceListPage.collectInvoiceEvidence(completed, { targetZero: 3, targetPaid: 2, maxPages: 8 })

    // verify
    invoiceListPage.assertZeroInvoicesShowCustomerAuthor(evidence) // COL-403 fix
    invoiceListPage.assertPaidInvoicesHaveBothBlocks(evidence)     // regression
    invoiceListPage.assertAddressesFormatCleanly(evidence)         // formatting
  })
})
