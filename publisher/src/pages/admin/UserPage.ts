import { Locator, Page, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import { envConfig } from '../../config/environment.config';
import { Logger } from '@utils/logger';

export class UserPage extends BasePage {

  // Profile Information
  private readonly authorFullname: Locator
  private readonly authorChronosHubID: Locator
  private readonly impersonateButton: Locator

  constructor(page: Page) {
    const config = envConfig.getConfig();
    super(page, `${config.baseUrl}user`);

    // Profile Information
    this.authorFullname = page.locator(`p:has(strong:text("Full Name")) em`)
    this.authorChronosHubID = page.locator(`p:has(strong:text("ChronosHub ID")) em`)
    // "Impersonate user" renders as <a class="chronosBtn" href="/magiclink/…"> (the magic-link code is dynamic)
    this.impersonateButton = page.getByRole('link', { name: /impersonate user/i })
  }

  /** Open a user's profile by ChronosHub id and impersonate them (→ their dashboard in user view). */
  async impersonate(authorId: string): Promise<void> {
    await this.goToUserProfile(authorId)
    await this.impersonateUser()
  }

  /** Open a user's profile directly by their ChronosHub id (authorId), e.g. from the articles API. */
  async goToUserProfile(authorId: string): Promise<void> {
    const config = envConfig.getConfig()
    await this.page.goto(`${config.baseUrl}user/${authorId}/`, { waitUntil: 'domcontentloaded', timeout: 120000 })
    await this.dismissPrivacyPopup()
    await this.verifyUrl(new RegExp(`/user/${authorId}`, 'i'))
    Logger.info(`👤 Opened user profile ${authorId}`)
  }

  /** Read the ChronosHub ID (PKID) shown on the profile — the internal id kept alongside the invoice number. */
  async getChronosHubId(): Promise<string> {
    await this.authorChronosHubID.waitFor({ state: 'visible' })
    return (await this.authorChronosHubID.textContent())?.trim() ?? ''
  }

  /** Click "Impersonate user"; the magic link logs in as the user and redirects to their dashboard. */
  async impersonateUser(): Promise<void> {
    await expect(this.impersonateButton, 'Impersonate user button not found on profile').toBeVisible()
    await this.impersonateButton.click()
    await this.page.waitForURL(/\/dashboard/, { timeout: 60000 })
    Logger.info('🎭 Impersonation triggered — redirected to user dashboard')
  }

  async validatePage(): Promise<void> {
    await this.authorChronosHubID.waitFor({ state: 'visible' })
    const chronosHubId = (await this.authorChronosHubID.textContent())?.trim() ?? ''
    await this.verifyUrl(new RegExp(`/user/${chronosHubId}`))
    Logger.info(`✅ User page URL validated — ChronosHub ID "${chronosHubId}" found in URL: ${this.page.url()}`)
  }

  async validateChronosHubId(expectedId: string): Promise<void> {
    await expect(this.authorChronosHubID).toHaveText(expectedId, { ignoreCase: true })
    Logger.info(`✅ ChronosHub ID validated on /user page: "${expectedId}"`)
  }

  /** The profile shows first, middle and last name; article cards and the articles API leave the middle name out. */
  async validateAuthorName(expectedName: string): Promise<void> {
    const words = expectedName.split(/\s+/).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    await expect(this.authorFullname).toHaveText(new RegExp(`^\\s*${words.join('\\s+(?:\\S+\\s+)*?')}\\s*$`))
    Logger.info(`✅ Author name validated on /user page: "${expectedName}"`)
  }
}
