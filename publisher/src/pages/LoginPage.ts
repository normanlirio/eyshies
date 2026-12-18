import { Page, Locator } from '@playwright/test';
import { BasePage } from './BasePage';
import { envConfig } from '../config/environment.config';

export class LoginPage extends BasePage {
  private readonly usernameInput: Locator;
  private readonly passwordInput: Locator;
  private readonly loginButton: Locator;
  private readonly errorMessage: Locator;

  constructor(page: Page) {
    const config = envConfig.getConfig();
    super(page, config.loginUrl);

    const isEmerald =
      envConfig.getEnvironment() === 'prod' &&
      config.baseUrl.toLowerCase().includes('emerald');

    if (isEmerald) {
      // Emerald (prod) login locators
      this.usernameInput = page.locator('#loginId');
      this.loginButton   = page.locator("form[name='loginform'] button[type='submit']");
    } else {
      // Common login locators (dev / staging / other prod)
      this.usernameInput = page.locator('#loginEmail');
      this.loginButton   = page.locator('#loginPage button[type="submit"]');
    }
    
    this.passwordInput = page.locator('#loginPassword');
    this.errorMessage = page.locator('.error-message');
  }

  async login(username: string, password: string): Promise<void> {
    await this.fill(this.usernameInput, username);
    await this.fill(this.passwordInput, password);
    await this.click(this.loginButton.first());
  }

  async loginWithDefaultCredentials(): Promise<void> {
    const config = envConfig.getConfig();
    await this.login(config.username, config.password);
  }

  async dismissConsentIfPresent(): Promise<void> {
    // Cookiebot (prod)
    const cybot = this.page.locator('#CybotCookiebotDialog');
    if (await cybot.first().waitFor({ state: 'visible', timeout: 6000 }).then(() => true).catch(() => false)) {
      const decline = this.page.locator('#CybotCookiebotDialogBodyButtonDecline');
      const allow = this.page.locator('#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll, #CybotCookiebotDialogBodyButtonAccept');
      if (await decline.isVisible().catch(() => false)) await decline.click().catch(() => {});
      else if (await allow.first().isVisible().catch(() => false)) await allow.first().click().catch(() => {});
      await cybot.first().waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    }
    // App's "We Value Your Privacy!" dialog (staging / pre-prod)
    const accept = this.page.getByRole('button', { name: /accept all/i });
    if (await accept.waitFor({ state: 'visible', timeout: 4000 }).then(() => true).catch(() => false)) {
      await accept.click().catch(() => {});
    }
  }

  async loginAndSaveState(attempts = 3): Promise<void> {
    let lastErr: unknown;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        await this.navigate();
        await this.dismissConsentIfPresent();
        await this.verifyLoginPageLoaded();
        await this.loginWithDefaultCredentials();
        await this.saveAuthState(); // waits for dashboard redirect + writes state.json
        console.log(`✅ Authenticated on attempt ${attempt}/${attempts}`);
        return;
      } catch (e) {
        lastErr = e;
        console.log(`⚠️ Auth attempt ${attempt}/${attempts} failed: ${String((e as Error)?.message || e).slice(0, 140)}`);
        if (attempt < attempts) await this.page.waitForTimeout(3000 * attempt);
      }
    }
    throw new Error(`Failed to authenticate after ${attempts} attempts: ${String((lastErr as Error)?.message || lastErr)}`);
  }

  async getErrorMessage(): Promise<string> {
    return await this.getText(this.errorMessage);
  }

  async isErrorMessageVisible(): Promise<boolean> {
    return await this.isVisible(this.errorMessage);
  }

  async verifyLoginPageLoaded(): Promise<void> {
    await this.verifyElementVisible(this.usernameInput);
    await this.verifyElementVisible(this.passwordInput);
    await this.verifyElementVisible(this.loginButton);
  }
}
