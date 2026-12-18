import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import { envConfig } from '../../config/environment.config';
import { Logger } from '@utils/logger';

export class PeoplePage extends BasePage {

  // People / researchers search (legacy /researchers/ page)
  private readonly searchInput: Locator;
  private readonly resultCards: Locator;

  constructor(page: Page) {
    const config = envConfig.getConfig();
    super(page, `${config.baseUrl}researchers`);

    // GET search form: <input type="search" name="q" class="halfRoundInput">
    this.searchInput = page.locator('input[name="q"]');
    // One card per result: <ul class="researcher-list"><li class="researcher view">…</li></ul>
    this.resultCards = page.locator('ul.researcher-list li.researcher');
  }

  async validatePage(): Promise<void> {
    // Allow a trailing "?query" or "#fragment" (the consent ACCEPT ALL <a href="#"> can add one).
    await this.verifyUrl(/\/researchers\/?([?#].*)?$/);
  }

  /** Type a name/email and submit the search form (GET → /researchers/?q=…). */
  async searchUser(term: string): Promise<void> {
    await expect(this.searchInput).toBeVisible();
    await this.searchInput.fill(term);
    await this.searchInput.press('Enter');
    await this.waitForPageReady();
    await this.verifyUrl(/\/researchers\/?\?.*q=/);
    Logger.info(`🔎 Searched People for "${term}"`);
  }

  /** Open the profile of the result card matching the given name via its "Show profile" link. */
  async openUserProfile(name: string): Promise<void> {
    const card = this.resultCards.filter({ hasText: name }).first();
    await expect(card, `No People result card found for "${name}"`).toBeVisible();
    const showProfile = card.getByRole('link', { name: /show profile/i });
    await expect(showProfile).toBeVisible();
    await showProfile.click();
    await this.waitForPageReady();
    await this.verifyUrl(/\/user\//);
    Logger.info(`👤 Opened profile for "${name}"`);
  }
}
