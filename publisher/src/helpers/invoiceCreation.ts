import { Logger } from '@utils/logger'
import { addNoLicenceId } from '@utils/noLicenceCache'
import type { DashboardPage } from '@pages/admin/DashboardPage'
import type { UserPage } from '@pages/admin/UserPage'
import type { PublishingOptionsPage } from '@pages/admin/PublishingOptionsPage'
import type { CheckoutPage, CheckoutAddress } from '@pages/admin/CheckoutPage'
import type { PaymentConfirmationPage } from '@pages/admin/PaymentConfirmationPage'
import type { InvoiceListPage } from '@pages/admin/InvoiceListPage'

/** The page objects the creation flow drives (all bound to the currently-active env config). */
export interface InvoicePages {
  dashboardPage: DashboardPage
  userPage: UserPage
  publishingOptionsPage: PublishingOptionsPage
  checkoutPage: CheckoutPage
  paymentConfirmationPage: PaymentConfirmationPage
  invoiceListPage: InvoiceListPage
}

/** Minimal article shape the flow needs (a superset-compatible slice of ArticleAPIItem). */
export interface CreatableArticle {
  authorId: string
  manuscriptId: string
  title: string
  authorName: string
  oaStatus?: string
}

export interface CreateInvoiceOpts {
  copyrightHolder: string
  address: CheckoutAddress
  resetQueue: string[]          // manuscript IDs to reset in afterEach (pushed once attempted)
  cacheNoLicence?: boolean      // cache "no priced licence" articles (default true)
  skipAuthRestore?: boolean     // don't restore the primary's state.json (context is already logged in
                                // as a different account, e.g. Rule 9's secondary publisher)
}

/**
 * Create one invoice from a candidate article (impersonate → publish → checkout → read number).
 * Returns the 5-digit invoice number, or null if the article is skipped (not under the user / already
 * partway / no priced licence / Send Invoice failed). Throws ONLY if an invoice was committed but its
 * number can't be recovered — so the caller stops rather than creating duplicates.
 *
 * Publisher-agnostic: the page objects read the active env config, so overriding the config (e.g. for
 * a second publisher) before calling this creates the invoice on that publisher.
 */
export async function createInvoiceFrom(
  p: InvoicePages,
  article: CreatableArticle,
  opts: CreateInvoiceOpts,
): Promise<string | null> {
  const { copyrightHolder, address, resetQueue } = opts
  const cacheNoLicence = opts.cacheNoLicence ?? true
  const sessionOpts = { restoreAuth: !opts.skipAuthRestore }
  let committed = false
  try {
    await p.dashboardPage.ensureAdminSession(sessionOpts)
    await p.userPage.impersonate(article.authorId)
    await p.dashboardPage.validateUserViewActive()
    await p.dashboardPage.openAcceptedArticlesTab()

    const state = await p.dashboardPage.findArticleState(article.manuscriptId)
    if (!state.present) {
      Logger.info(`SKIP (not under impersonated user) — ${article.manuscriptId} "${article.title}"`)
      return null
    }
    if (state.progress >= 50) {
      Logger.info(`SKIP (already ${state.progress}% — partway/invoiced leftover) — ${article.manuscriptId} "${article.title}"`)
      return null
    }

    await p.dashboardPage.validateArticleMatches(article.manuscriptId, article.title)
    await p.dashboardPage.validateArticleReadyForPublishing(article.manuscriptId)

    await p.dashboardPage.selectPublishingOption(article.manuscriptId)
    resetQueue.push(article.manuscriptId)
    if (!(await p.publishingOptionsPage.completePublishingSelection(copyrightHolder))) {
      if (cacheNoLicence) addNoLicenceId(article.manuscriptId)
      Logger.info(`SKIP (no priced licence${cacheNoLicence ? ', cached — future runs skip it' : ''}) — "${article.title}" | oaStatus="${article.oaStatus}"`)
      return null
    }
    let invoiced = await p.checkoutPage.completeInvoiceCheckout(address)
    let recoveredNumber: string | null = null

    const MAX_RETRIES = 2
    for (let attempt = 1; attempt <= MAX_RETRIES && !invoiced && recoveredNumber == null; attempt++) {
      await p.dashboardPage.goToUserDashboard()
      await p.dashboardPage.openAcceptedArticlesTab()
      const retry = await p.dashboardPage.findArticleState(article.manuscriptId)
      if (retry.progress >= 75) {
        Logger.warn(`"${article.title}" is at ${retry.progress}% — invoice created despite the glitch; recovering its number`)
        await p.dashboardPage.ensureAdminSession(sessionOpts)
        recoveredNumber = await p.invoiceListPage.findInvoiceNumberByManuscript(article.manuscriptId)
        break
      }
      Logger.info(`Retry ${attempt}/${MAX_RETRIES} — resuming Send Invoice for "${article.title}" (at ${retry.progress}%)`)
      await p.dashboardPage.selectPublishingOption(article.manuscriptId)
      if (await p.publishingOptionsPage.completePublishingSelection(copyrightHolder)) {
        invoiced = await p.checkoutPage.completeInvoiceCheckout(address)
      }
    }

    if (!invoiced && recoveredNumber == null) {
      Logger.info(`Skipping "${article.title}" — Send Invoice failed after ${MAX_RETRIES} retries`)
      return null
    }
    committed = true // invoice placed; a later failure recovers the number, never re-creates

    if (recoveredNumber != null) return recoveredNumber
    await p.paymentConfirmationPage.validatePage()
    await p.paymentConfirmationPage.validateDetails({ articleTitle: article.title, author: article.authorName })
    return await p.paymentConfirmationPage.downloadAndReadInvoiceNumber()
  } catch (e) {
    const msg = (e as Error).message.split('\n')[0]
    if (committed) {
      // An invoice exists — recover its number rather than skip (a skip would create a duplicate).
      Logger.warn(`Post-commit failure for "${article.title}" (${msg}) — recovering invoice number`)
      await p.dashboardPage.ensureAdminSession(sessionOpts)
      const num = await p.invoiceListPage.findInvoiceNumberByManuscript(article.manuscriptId)
      if (!num) throw e
      return num
    }
    Logger.warn(`SKIP (error) — ${article.manuscriptId} "${article.title}": ${msg}`)
    return null
  }
}
