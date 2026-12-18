import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import { envConfig } from '../../config/environment.config';
import { Logger } from '@utils/logger';

export class DashboardPage extends BasePage {
  private readonly dashboardBanner: Locator;
  private readonly userViewEnabled: Locator;
  private readonly exitViewLink: Locator;

  // Read per-call (not an import-time const) so a runtime config override (e.g. Rule 9's secondary
  // publisher) is honored. Normal runs read the same value as before — no behavior change.
  private get appOrigin(): string {
    return new URL(envConfig.getConfig().baseUrl).origin;
  }

  constructor(page: Page) {
    const config = envConfig.getConfig()
    super(page, `${config.baseUrl}dashboard`)

    this.dashboardBanner = page.locator("div[class='DashboardBannerContainer']")
    // Shown in the sidebar only while impersonating: "User view enabled" + an "Exit view" link
    this.userViewEnabled = page.getByText('User view enabled', { exact: false })
    this.exitViewLink = page.getByText('Exit view', { exact: false })
  }

  async validateUserViewActive(): Promise<void> {
    await this.verifyUrl(/\/dashboard\/?(\?.*)?$/)
    await this.verifyElementVisible(this.userViewEnabled)
    await this.verifyElementVisible(this.exitViewLink)
  }

  async isUserViewActive(): Promise<boolean> {
    return await this.userViewEnabled.isVisible().catch(() => false)
  }

  async goToUserDashboard(): Promise<void> {
    await this.navigate()
    await this.dismissPrivacyPopup()
    await this.validateUserViewActive()
    Logger.info('🏠 Back on the user dashboard (still impersonating)')
  }

  async exitUserView(): Promise<void> {
    await expect(this.exitViewLink, 'Exit view link should be visible while impersonating').toBeVisible()
    await this.exitViewLink.click()
    await this.page.waitForLoadState('domcontentloaded').catch(() => {})
    await expect(this.userViewEnabled, 'Impersonation banner should disappear after exiting user view')
      .toBeHidden({ timeout: 30000 })
    Logger.info('🚪 Exited impersonation (user view)')
  }

  // restoreAuth=false skips the saved-state (state.json) restore and just navigates to the dashboard.
  // Use it when the current context is already logged in via a different account (e.g. Rule 9's
  // secondary publisher, in its own context) — restoring the primary's state.json would clobber it.
  async ensureAdminSession(opts: { restoreAuth?: boolean } = {}): Promise<void> {
    if (opts.restoreAuth === false) {
      await this.navigate()
    } else {
      await this.navigateWithAuth()
    }
    await this.dismissPrivacyPopup()
    if (await this.isUserViewActive()) {
      await this.exitUserView()
      await this.dismissPrivacyPopup()
    }
  }

  protected async waitForPageReady(): Promise<void> {
    await this.page.waitForLoadState('domcontentloaded')
    await this.dashboardBanner.waitFor({ state: 'visible', timeout: 60000 })
  }

  async validatePage(): Promise<void> {
    await this.verifyUrl(/\/dashboard\/?(\?.*)?$/)
  }

  async verifyHomePageLoaded(): Promise<void> {
    await this.waitForPageReady()
  }

  async navigateToAgreementManagerPage(): Promise<void> {
    // Direct URL nav like the other suites — a sidebar menu click can hang on slow envs.
    await this.page.goto(`${this.appOrigin}/app/agreement-manager`)
  }

  async navigateToJournalManagerPage(): Promise<void> {
    await this.clickByText('Journal Manager')
  }

  async clickMenuItem(item: string): Promise<void> {
    await this.clickByText(item)
  }

  async navigateToAllArticles(): Promise<void> {
    await this.page.goto(`${this.appOrigin}/app/article-list`);
  }

  async navigateToArticleReportPage(): Promise<void> {
    await this.page.goto(`${this.appOrigin}/app/article-report`);
  }

  async navigateToInvoiceList(): Promise<void> {
    await this.page.goto(`${this.appOrigin}/app/invoice-list`);
  }

  async openAcceptedArticlesTab(): Promise<void> {
    const content = this.page.locator('#acceptedarticlesContent')
    const alreadyOpen = await content.evaluate(el => el.classList.contains('visible')).catch(() => false)
    if (!alreadyOpen) {
      await this.page.locator('div.acceptedArticlesHeader').click()
    }
    await expect(content, 'Accepted articles content did not become visible').toHaveClass(/visible/, { timeout: 15000 })
    Logger.info('📂 Accepted articles tab open')
  }

  // Anchor on the Manuscript ID, not the title — long titles are truncated in the card headline.
  private articleCard(manuscriptId: string): Locator {
    return this.page
      .locator('#acceptedarticlesContent')
      .getByText(manuscriptId, { exact: false })
      .locator('xpath=ancestor::div[contains(concat(" ", normalize-space(@class), " "), " article ")][1]')
      .first()
  }

  // Progress ring (div.articleInfo-chart.chart-N): <50% fresh, 50% agreement selected, 75% invoiced.
  async findArticleState(manuscriptId: string): Promise<{ present: boolean; progress: number }> {
    const card = this.articleCard(manuscriptId)
    const present = await card
      .waitFor({ state: 'visible', timeout: 10000 })
      .then(() => true)
      .catch(() => false)
    if (!present) return { present: false, progress: 0 }
    const cls = (await card.locator("[class*='articleInfo-chart']").first().getAttribute('class').catch(() => '')) ?? ''
    const m = cls.match(/chart-(\d+)/)
    const progress = m ? Number(m[1]) : 0
    Logger.info(`Article ${manuscriptId} progress = ${progress}%`)
    return { present: true, progress }
  }

  async validateArticleReadyForPublishing(manuscriptId: string): Promise<void> {
    const card = this.articleCard(manuscriptId)
    await expect(card, `Article card "${manuscriptId}" not found on dashboard`).toBeVisible()
    await expect(card.getByText(/action required/i)).toBeVisible()
    await expect(card.getByText(/licen[sc]e pending/i)).toBeVisible()
    await expect(card.getByRole('link', { name: /select publishing option/i })).toBeVisible()
    Logger.info(`✅ Article ${manuscriptId} is Action required / Licence pending with a Select publishing option button`)
  }

  async validateArticleMatches(manuscriptId: string, title?: string): Promise<void> {
    const card = this.articleCard(manuscriptId)
    await expect(card, `Article with Manuscript ID "${manuscriptId}" not found under the impersonated user`).toBeVisible()
    if (title) {
      // Match a prefix — the headline truncates long titles.
      const prefix = title.replace(/\s+/g, ' ').trim().slice(0, 25)
      await expect(card, `Card ${manuscriptId} should show the article title (prefix "${prefix}…")`).toContainText(prefix)
    }
    Logger.info(`✅ Impersonated user has article ${manuscriptId}${title ? ` ("${title.slice(0, 40)}…")` : ''}`)
  }

  async selectPublishingOption(manuscriptId: string): Promise<void> {
    const card = this.articleCard(manuscriptId)
    // Anchor on the href (fresh card = "Select publishing option", resumed = status link; both link here).
    const cta = card.locator("a[href*='/publishingoptions/']").first()
    await expect(cta, `Publishing-options link not found for ${manuscriptId}`).toBeVisible()
    // Navigate directly (a dashboard overlay can intercept the click); 'commit' — pre-prod is slow.
    const href = await cta.getAttribute('href')
    if (href) {
      await this.page.goto(href.startsWith('http') ? href : `${this.appOrigin}${href}`, {
        waitUntil: 'commit',
        timeout: 120000,
      })
    } else {
      await cta.click()
    }
    await this.page.waitForURL(/\/(publishingoptions|checkout)\//, { timeout: 120000 }) // retry may redirect to checkout

    Logger.info(`➡️  Opened publishing options for ${manuscriptId}`)
  }

}
