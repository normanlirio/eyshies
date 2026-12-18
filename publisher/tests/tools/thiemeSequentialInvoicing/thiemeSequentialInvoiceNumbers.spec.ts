import { test, expect } from '@fixtures/base.fixture'
import { Logger } from '@utils/logger'
import { loadNoLicenceIds } from '@utils/noLicenceCache'
import { createInvoiceFrom as createInvoiceFromHelper } from '@helpers/invoiceCreation'
import { downloadBillingReport } from '@utils/billingReportDownload'
import { loadBillingReportRows } from '@utils/billingReportCrossCheck'
import { logManualResetSummary, type ManualReset } from '@utils/manualResetSummary'
import { envConfig } from '@config/environment.config'
import type { CheckoutAddress } from '@pages/admin/CheckoutPage'

const COPYRIGHT_HOLDER = 'Author(s)'
const INVOICE_COUNT = Number(process.env.INVOICE_COUNT) || 3

const CHECKOUT_ADDRESS: CheckoutAddress = {
  street: '123 Test Street',
  city: 'Berlin',
  postalCode: '10115',
  country: 'Germany',
  phone: '1701234567',
}

// Articles invoiced this run, reset in afterEach (best-effort). Keyed by Manuscript ID.
const RESET_QUEUE: string[] = []

// Serial: these tests mint REAL invoices from a shared, ever-incrementing counter. Anything else
// creating a Thieme invoice mid-run would break the "each number = previous + 1" assertion, so they
// must never run in parallel with each other. Also run the spec with `--workers=1` (see npm scripts).
test.describe.configure({ mode: 'serial' })

test.describe('COL-440 — Thieme sequential invoice numbers (pre-prod)', () => {

  test('Invoice numbers are sequential and gap-free across distinct articles', { tag: '@COL-440' }, async ({
    dashboardPage,
    publicationPage,
    userPage,
    publishingOptionsPage,
    checkoutPage,
    paymentConfirmationPage,
    invoiceListPage,
    creditNoteToolPage,
  }) => {
    test.setTimeout(30 * 60 * 1000)
    Logger.info('Starting COL-440 sequential invoice-number test')

    await dashboardPage.ensureAdminSession()
    const knownNoLicence = loadNoLicenceIds()
    const candidates = (await publicationPage.findLicensePendingArticles())
      .filter(a => !knownNoLicence.has(a.manuscriptId))
    expect(candidates.length, 'Need at least one license-pending article').toBeGreaterThan(0)

    const invoiceNumbers: number[] = []
    const created: { number: string; manuscriptId: string; title: string }[] = []
    // Shared creation flow (impersonate → publish → checkout → read number), bound to this run's
    // fixtures + config. See @helpers/invoiceCreation for the full behavior/contract.
    const pages = { dashboardPage, userPage, publishingOptionsPage, checkoutPage, paymentConfirmationPage, invoiceListPage }
    const createInvoiceFrom = (article: (typeof candidates)[number]) =>
      createInvoiceFromHelper(pages, article, { copyrightHolder: COPYRIGHT_HOLDER, address: CHECKOUT_ADDRESS, resetQueue: RESET_QUEUE })

    for (const article of candidates) {
      if (invoiceNumbers.length >= INVOICE_COUNT) break
      const invoiceNo = await createInvoiceFrom(article)
      if (invoiceNo == null) continue
      expect(invoiceNo, 'Invoice number should be 5 digits, no prefix/letters').toMatch(/^\d{5}$/)
      invoiceNumbers.push(Number(invoiceNo))
      created.push({ number: invoiceNo, manuscriptId: article.manuscriptId, title: article.title })
      Logger.info(`INVOICE ${invoiceNumbers.length}/${INVOICE_COUNT} — "${article.title}": ${invoiceNo}`)
    }

    expect(
      invoiceNumbers.length,
      `Created only ${invoiceNumbers.length} of ${INVOICE_COUNT} invoices — not enough invoiceable articles`,
    ).toBe(INVOICE_COUNT)

    for (let i = 1; i < invoiceNumbers.length; i++) {
      expect(
        invoiceNumbers[i],
        `Invoice #${i + 1} (${invoiceNumbers[i]}) should be the previous (${invoiceNumbers[i - 1]}) + 1 — ` +
          `sequence: [${invoiceNumbers.join(', ')}]`,
      ).toBe(invoiceNumbers[i - 1] + 1)
    }
    Logger.info(`✅ Rule 2: sequential, gap-free invoice numbers: ${invoiceNumbers.join(', ')}`)

    await dashboardPage.ensureAdminSession()
    await invoiceListPage.verifyInvoicesListedByNumber(created)
    Logger.info('✅ Rule 3: invoices listed + searchable by their sequential number')

    // Credit note (rules 5–6) — cancel a clean (non-credit-note) Payment-completed invoice via the
    // credit-note tool and create a replacement. NOTE: this cancels a real pre-prod invoice (not
    // reset in afterEach). Sequential-number validation of the credit note follows separately.
    const cnTarget = await invoiceListPage.findCleanPaymentCompletedInvoice()
    expect(cnTarget, 'Need a clean Payment-completed invoice for the credit-note test').toBeTruthy()
    await creditNoteToolPage.open(cnTarget!.publicationId, cnTarget!.invoiceId)
    await creditNoteToolPage.validateInitialState(cnTarget!.invoiceId)
    await creditNoteToolPage.issueCreditNoteWithReplacement('Automated COL-440 credit note test', '100')
    await creditNoteToolPage.validateAlreadyCancelled()
    Logger.info(`✅ Credit note issued for invoice ${cnTarget!.invoiceId} (+ replacement)`)

    // Rule 5 — the replacement invoice continues the sequence. Fetch the credit-noted publication's
    // invoices, find the positive replacement, open its invoice form, and assert its reference is a
    // valid sequential number beyond the ones we created (the series only moves forward).
    const pubInvoices = (await invoiceListPage.fetchInvoicesByManuscript(cnTarget!.publisherReferenceId))
      .filter(i => i.publicationId === cnTarget!.publicationId)
    Logger.info(`Credit-note publication invoices: ${pubInvoices.map(i => `${i.invoiceReference}(price ${i.invoicePrice}, ${i.statusLabel}, id ${i.invoiceId})`).join(' | ')}`)

    const replacement = pubInvoices
      .filter(i => (i.invoicePrice ?? 0) > 0 && String(i.invoiceReference).trim() !== String(cnTarget!.invoiceReference).trim())
      .sort((a, b) => Number(b.invoiceReference) - Number(a.invoiceReference))[0]
    expect(replacement, 'Replacement invoice not found for the credit-noted publication').toBeTruthy()

    const replacementRef = String(replacement.invoiceReference).trim()
    expect(replacementRef, 'Replacement invoice reference should be 5 digits').toMatch(/^\d{5}$/)
    expect(Number(replacementRef), 'Replacement should continue the series (beyond our created invoices)')
      .toBeGreaterThan(Math.max(...invoiceNumbers))
    await creditNoteToolPage.openInvoiceForm(cnTarget!.publicationId, replacement.invoiceId)
    Logger.info(`✅ Rule 5: replacement invoice ${replacementRef} continues the series (our max ${Math.max(...invoiceNumbers)})`)

    // Rule 6 — the series stays continuous after a credit note. Create another invoice and assert
    // its reference is exactly the replacement's + 1 (no gap, no reuse).
    const seriesMax = Number(replacementRef)
    let rule6Ref: number | null = null
    for (const article of candidates) {
      if (created.some(c => c.manuscriptId === article.manuscriptId)) continue
      const invoiceNo = await createInvoiceFrom(article)
      if (invoiceNo == null) continue
      expect(invoiceNo, 'Post-credit-note invoice number should be 5 digits').toMatch(/^\d{5}$/)
      rule6Ref = Number(invoiceNo)
      created.push({ number: invoiceNo, manuscriptId: article.manuscriptId, title: article.title })
      break
    }
    expect(rule6Ref, 'Could not create a post-credit-note invoice for Rule 6').not.toBeNull()
    expect(
      rule6Ref,
      `New invoice ${rule6Ref} should continue the series after the credit note (replacement ${seriesMax} + 1)`,
    ).toBe(seriesMax + 1)
    Logger.info(`✅ Rule 6: post-credit-note invoice ${rule6Ref} = replacement ${seriesMax} + 1`)
  })

  // Rule 7 — the billing report shows the same sequential number + amount as the platform.
  // Report-driven: sample rows that already carry a sequential "Invoice Ref", and for each confirm
  // the platform's invoiceReference + amount match. Standalone (doesn't need the creation flow).
  test('Billing report invoice numbers + amounts match the platform', { tag: '@COL-440' }, async ({
    dashboardPage,
    invoiceListPage,
    page,
  }) => {
    test.setTimeout(15 * 60 * 1000)
    await dashboardPage.ensureAdminSession()

    const origin = new URL(envConfig.getConfig().baseUrl).origin
    Logger.info('📊 Rule 7 — downloading the Thieme billing report to cross-check against the platform (retries until a complete file)')
    const dl = await downloadBillingReport(page, origin, { maxAttempts: 5 })
    expect(dl.ok, `Billing report download failed: ${dl.lastReason}`).toBe(true)
    const rows = loadBillingReportRows(dl.savedPath!)
    Logger.info(`📊 Billing report ready (${dl.rows} rows) — cross-checking the 5 most recent sequential invoices against the platform`)

    // Sequential-feature invoices = report rows with a populated 5-digit "Invoice Ref".
    // Take the MOST RECENT ones (highest Invoice Ref) — validate current activity, not the oldest.
    const sample = rows
      .filter(r => /^\d{5}$/.test(r.invoiceRef) && r.manuscriptId && /^\d+$/.test(r.invoiceNumber))
      .sort((a, b) => Number(b.invoiceRef) - Number(a.invoiceRef))
      .slice(0, 5)
    expect(sample.length, 'No report rows with a sequential Invoice Ref to cross-check').toBeGreaterThan(0)

    for (const row of sample) {
      const invoices = await invoiceListPage.fetchInvoicesByManuscript(row.manuscriptId)
      const match = invoices.find(i => String(i.invoiceId) === row.invoiceNumber)
      expect(match, `Platform should have invoice id ${row.invoiceNumber} (manuscript ${row.manuscriptId})`).toBeTruthy()
      expect(
        String(match!.invoiceReference).trim(),
        `Report "Invoice Ref" (${row.invoiceRef}) should equal the platform sequential number for id ${row.invoiceNumber}`,
      ).toBe(row.invoiceRef)
      expect(
        Math.abs((match!.invoicePrice ?? 0) - row.invoiceTotal),
        `Report "Invoice Total" (${row.invoiceTotal}) should equal the platform amount (${match!.invoicePrice}) for ${row.invoiceRef}`,
      ).toBeLessThan(0.01)
      Logger.info(`✅ Report Invoice Ref ${row.invoiceRef} = platform ${match!.invoiceReference}, total ${row.invoiceTotal} (old id ${row.invoiceNumber})`)
    }
    Logger.info(`✅ Rule 7: billing report matches the platform for ${sample.length} invoice(s)`)
  })


  test.afterEach(async ({ dashboardPage, licenseManagementPage }) => {
    if (RESET_QUEUE.length === 0) return
    const publisher = new URL(envConfig.getConfig().baseUrl).host
    const failed: ManualReset[] = []
    try {
      await dashboardPage.exitUserView().catch(() => {})
      await licenseManagementPage.navigateWithAuth()
      await licenseManagementPage.dismissPrivacyPopup()
      await licenseManagementPage.validatePage()
      for (const manuscriptId of RESET_QUEUE) {
        await licenseManagementPage
          .resetPublication(manuscriptId, manuscriptId)
          .catch(e => { Logger.warn(`Reset skipped for "${manuscriptId}": ${(e as Error).message}`); failed.push({ manuscriptId, publisher }) })
      }
    } catch (e) {
      Logger.warn(`Cleanup skipped: ${(e as Error).message}`)
      failed.push(...RESET_QUEUE.map(manuscriptId => ({ manuscriptId, publisher }))) // setup failed before the loop — nothing got reset
    } finally {
      logManualResetSummary(failed)
      RESET_QUEUE.length = 0
    }
  })
})
