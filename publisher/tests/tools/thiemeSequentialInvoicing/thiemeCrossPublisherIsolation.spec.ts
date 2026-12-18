import { test, expect } from '@fixtures/base.fixture'
import type { Browser } from '@playwright/test'
import { Logger } from '@utils/logger'
import { loadNoLicenceIds } from '@utils/noLicenceCache'
import { logManualResetSummary, type ManualReset } from '@utils/manualResetSummary'
import { envConfig } from '@config/environment.config'
import { createInvoiceFrom, type InvoicePages, type CreatableArticle, type CreateInvoiceOpts } from '@helpers/invoiceCreation'
import type { CheckoutAddress } from '@pages/admin/CheckoutPage'
import { LoginPage } from '@pages/LoginPage'
import { DashboardPage } from '@pages/admin/DashboardPage'
import { UserPage } from '@pages/admin/UserPage'
import { PublicationPage } from '@pages/admin/PublicationPage'
import { PublishingOptionsPage } from '@pages/admin/PublishingOptionsPage'
import { CheckoutPage } from '@pages/admin/CheckoutPage'
import { PaymentConfirmationPage } from '@pages/admin/PaymentConfirmationPage'
import { InvoiceListPage } from '@pages/admin/InvoiceListPage'
import { LicenseManagementPage } from '@pages/admin/LicenseManagementPage'

/**
 * COL-440 Rule 9 — other publishers are not affected by the Thieme sequential numbering.
 *
 * Runs against a Thieme env with the feature ON (primary = ENVIRONMENT, e.g. `stagingthieme`) plus a
 * second publisher on the SAME backend (secondary = RULE9_SECONDARY_PREFIX, default STAGING =
 * demo-publisher). Both share the admin account. Run with `--workers=1`.
 *
 *   Prereqs: set STAGINGTHIEME_APP_PASSWORD in .env, then
 *     cross-env ENVIRONMENT=stagingthieme npx playwright test tests/Authentication/save-auth.spec.ts
 *     cross-env ENVIRONMENT=stagingthieme npx playwright test tests/tools/thiemeSequentialInvoicing/thiemeCrossPublisherIsolation.spec.ts --workers=1
 */

const COPYRIGHT_HOLDER = 'Author(s)'
const CHECKOUT_ADDRESS: CheckoutAddress = {
  street: '123 Test Street',
  city: 'Berlin',
  postalCode: '10115',
  country: 'Germany',
  phone: '1701234567',
}

// Serial + single-worker: this mints REAL invoices from shared, incrementing counters and mutates
// the global env config (overrideConfig/restoreConfig), so it must never run in parallel with itself
// or the sequential spec. Run with `--workers=1` (see npm scripts).
test.describe.configure({ mode: 'serial' })

const THIEME_RESET: string[] = []      // Thieme articles — reset in afterEach (primary LM)
const SECONDARY_TOUCHED: string[] = [] // secondary-publisher articles — reset in afterEach (its own LM)

// Reset the secondary publisher's touched articles in a fresh context with its OWN admin login, so a
// Rule 9 run cleans up after itself on the other publisher too (no manual reset). Best-effort.
// The caller must have the config overridden to the secondary before calling (page objects read it).
async function resetSecondaryArticles(browser: Browser, secCfg: ReturnType<typeof envConfig.getConfigForPrefix>, queue: string[]): Promise<string[]> {
  const failed: string[] = []
  const ctx = await browser.newContext({ viewport: secCfg.viewport })
  const p = await ctx.newPage()
  try {
    const login = new LoginPage(p)
    await login.navigate()
    await login.loginWithDefaultCredentials()
    await p.waitForURL(u => u.pathname.includes('dashboard'), { timeout: secCfg.timeout * 2 }).catch(() => {})
    const lm = new LicenseManagementPage(p)
    await lm.navigate()
    await lm.dismissPrivacyPopup()
    await lm.validatePage()
    for (const manuscriptId of queue) {
      if (!manuscriptId) continue
      await lm
        .resetPublication(manuscriptId, manuscriptId)
        .catch(e => { Logger.warn(`Secondary reset skipped for "${manuscriptId}": ${(e as Error).message}`); failed.push(manuscriptId) })
    }
  } finally {
    await ctx.close().catch(() => {})
  }
  return failed
}

test.describe('COL-440 Rule 9 — other publishers unaffected (cross-publisher isolation)', () => {

  test('An invoice on another publisher does not affect the Thieme sequence', { tag: '@COL-440' }, async ({
    page, dashboardPage, userPage, publicationPage, publishingOptionsPage, checkoutPage, paymentConfirmationPage, invoiceListPage,
  }) => {
    test.setTimeout(30 * 60 * 1000)
    const primary: InvoicePages = { dashboardPage, userPage, publishingOptionsPage, checkoutPage, paymentConfirmationPage, invoiceListPage }
    const primaryOpts: CreateInvoiceOpts = { copyrightHolder: COPYRIGHT_HOLDER, address: CHECKOUT_ADDRESS, resetQueue: THIEME_RESET }
    const knownNoLicence = loadNoLicenceIds()
    const used = new Set<string>()

    // Walk license-pending candidates and return the first that yields an invoice number. Skip
    // articles already cached as having no priced licence (e.g. editorial compilations) so we don't
    // re-attempt them; createInvoiceFrom caches any new ones it discovers. When `preferId` is given
    // (e.g. a known-good demo article), try that one FIRST, then fall back to the rest of the list.
    const createOne = async (pages: InvoicePages, publication: PublicationPage, opts: CreateInvoiceOpts, preferId?: string): Promise<string | null> => {
      let candidates = await publication.findLicensePendingArticles()
      if (preferId) {
        candidates = [...candidates].sort((a, b) => Number(b.manuscriptId === preferId) - Number(a.manuscriptId === preferId))
        if (candidates.some(a => a.manuscriptId === preferId)) Logger.info(`Prioritising pinned secondary article: ${preferId}`)
        else Logger.warn(`Pinned secondary article "${preferId}" is not in the license-pending list — falling back to the full list`)
      }
      for (const article of candidates) {
        if (used.has(article.manuscriptId) || knownNoLicence.has(article.manuscriptId)) continue
        const num = await createInvoiceFrom(pages, article as CreatableArticle, opts)
        if (num != null) { used.add(article.manuscriptId); return num }
      }
      return null
    }

    // 1) Thieme invoice → N
    await dashboardPage.ensureAdminSession()
    const firstNo = await createOne(primary, publicationPage, primaryOpts)
    expect(firstNo, 'Could not create the first Thieme invoice').not.toBeNull()
    expect(firstNo!, 'Thieme invoice should be a 5-digit sequential number').toMatch(/^\d{5}$/)
    const N = Number(firstNo)
    Logger.info(`✅ Thieme invoice N = ${N}`)

    // 2) One invoice on the SECONDARY publisher. Run it in its OWN browser context (fresh cookies,
    //    its own login) so the two publishers' sessions never collide on the shared *.chronoshub.io
    //    domain. Override the config so the page objects target the secondary, and use
    //    skipAuthRestore so the creation flow doesn't restore the primary's state.json over it.
    const secondaryPrefix = process.env.RULE9_SECONDARY_PREFIX || 'STAGING'
    const secCfg = envConfig.getConfigForPrefix(secondaryPrefix)
    envConfig.overrideConfig(secCfg)
    const secondaryContext = await page.context().browser()!.newContext({ viewport: secCfg.viewport })
    const secPage = await secondaryContext.newPage()
    let demoNo: string | null = null
    try {
      const secLogin = new LoginPage(secPage)
      await secLogin.navigate()
      await secLogin.loginWithDefaultCredentials()
      await secPage.waitForURL(u => u.pathname.includes('dashboard'), { timeout: secCfg.timeout * 2 }).catch(() => {})
      const secPages: InvoicePages = {
        dashboardPage: new DashboardPage(secPage),
        userPage: new UserPage(secPage),
        publishingOptionsPage: new PublishingOptionsPage(secPage),
        checkoutPage: new CheckoutPage(secPage),
        paymentConfirmationPage: new PaymentConfirmationPage(secPage),
        invoiceListPage: new InvoiceListPage(secPage),
      }
      demoNo = await createOne(secPages, new PublicationPage(secPage), {
        ...primaryOpts, resetQueue: SECONDARY_TOUCHED, cacheNoLicence: false, skipAuthRestore: true,
      }, process.env.RULE9_SECONDARY_MANUSCRIPT)
      expect(demoNo, `Could not create an invoice on the secondary publisher (${secondaryPrefix})`).not.toBeNull()
      Logger.info(`✅ Secondary (${secondaryPrefix}) invoice number = ${demoNo}`)
    } finally {
      await secondaryContext.close().catch(() => {})
      envConfig.restoreConfig()
    }
    // 9a — the other publisher's invoice must NOT have taken a Thieme sequential slot.
    expect(Number(demoNo), 'Secondary invoice must not equal the Thieme next number (N+1)').not.toBe(N + 1)
    expect(String(demoNo).trim(), 'Secondary invoice must differ from the Thieme number N').not.toBe(String(N))

    // 3) Another Thieme invoice → must be N+1 (unaffected by the secondary activity in between).
    await dashboardPage.ensureAdminSession()
    const secondNo = await createOne(primary, publicationPage, primaryOpts)
    expect(secondNo, 'Could not create the second Thieme invoice').not.toBeNull()
    expect(
      Number(secondNo),
      `Thieme should continue to N+1 (${N + 1}) after the ${secondaryPrefix} invoice — got ${secondNo}`,
    ).toBe(N + 1)
    Logger.info(`✅ Rule 9: ${secondaryPrefix} activity did not affect the Thieme sequence (${N} → ${N + 1}); secondary invoice ${demoNo}`)
  })

  test.afterEach(async ({ page, dashboardPage, licenseManagementPage }) => {
    const failed: ManualReset[] = []

    // 1) SECONDARY publisher (demo) — reset in its own context/login, then restore config.
    if (SECONDARY_TOUCHED.length > 0) {
      const secondaryPrefix = process.env.RULE9_SECONDARY_PREFIX || 'STAGING'
      const secCfg = envConfig.getConfigForPrefix(secondaryPrefix)
      const secPublisher = new URL(secCfg.baseUrl).host
      envConfig.overrideConfig(secCfg)
      try {
        const failedIds = await resetSecondaryArticles(page.context().browser()!, secCfg, SECONDARY_TOUCHED)
        failed.push(...failedIds.map(manuscriptId => ({ manuscriptId, publisher: secPublisher })))
      } catch (e) {
        Logger.warn(`Secondary cleanup skipped: ${(e as Error).message}`)
        failed.push(...SECONDARY_TOUCHED.map(manuscriptId => ({ manuscriptId, publisher: secPublisher })))
      } finally {
        envConfig.restoreConfig()
        SECONDARY_TOUCHED.length = 0
      }
    }

    // 2) PRIMARY (Thieme) — reset on its own License Management.
    if (THIEME_RESET.length > 0) {
      const publisher = new URL(envConfig.getConfig().baseUrl).host
      try {
        // Re-establish the PRIMARY admin session before touching its License Management (exits any
        // lingering impersonation and lands on a clean, authenticated admin page).
        await dashboardPage.ensureAdminSession()
        await licenseManagementPage.navigateWithAuth()
        await licenseManagementPage.dismissPrivacyPopup()
        await licenseManagementPage.validatePage()
        for (const manuscriptId of THIEME_RESET) {
          await licenseManagementPage
            .resetPublication(manuscriptId, manuscriptId)
            .catch(e => { Logger.warn(`Reset skipped for "${manuscriptId}": ${(e as Error).message}`); failed.push({ manuscriptId, publisher }) })
        }
      } catch (e) {
        Logger.warn(`Cleanup skipped: ${(e as Error).message}`)
        failed.push(...THIEME_RESET.map(manuscriptId => ({ manuscriptId, publisher }))) // setup failed before the loop — nothing got reset
      } finally {
        THIEME_RESET.length = 0
      }
    }

    logManualResetSummary(failed)
  })
})
