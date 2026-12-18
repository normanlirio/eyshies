import { Page, BrowserContext } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import * as fs from 'fs';
import * as path from 'path';

export class AuthHelper {
  private static readonly AUTH_STATE_PATH = path.join(process.cwd(), '.auth', 'state.json');

  static async authenticate(page: Page): Promise<void> {
    const loginPage = new LoginPage(page);

    // Navigate to login page
    await loginPage.navigate();
    await loginPage.verifyLoginPageLoaded();

    // Login with default credentials
    await loginPage.loginWithDefaultCredentials();

    // Wait for navigation after login (adjust based on your app's behavior)
    await page.waitForLoadState('networkidle');

    await AuthHelper.dismissCookieConsent(page);

    // Save authentication state
    await this.saveAuthState(page.context());

    console.log('✓ Authentication state saved');
  }

  private static async dismissCookieConsent(page: Page): Promise<void> {
    try {
      const consentDialog = page.getByRole('dialog', { name: 'We Value Your Privacy!' });
      const isVisible = await consentDialog.isVisible({ timeout: 5000 });
      if (isVisible) {
        await page.getByRole('button', { name: 'Accept All' }).click();
        await page.waitForLoadState('networkidle');
        console.log('✓ Cookie consent dismissed');
      }
    } catch {
      // Dialog did not appear — nothing to dismiss
    }
  }

  static getAuthStatePath(): string {
    return this.AUTH_STATE_PATH;
  }

  static async saveAuthState(context: BrowserContext): Promise<void> {
    const authDir = path.dirname(this.AUTH_STATE_PATH);
    if (!fs.existsSync(authDir)) {
      fs.mkdirSync(authDir, { recursive: true });
    }
    await context.storageState({ path: this.AUTH_STATE_PATH });
  }

  static async loadAuthState(context: BrowserContext): Promise<void> {
    if (!this.hasAuthState()) {
      throw new Error('No authentication state found. Please run the auth setup first.');
    }
  }

  static hasAuthState(): boolean {
    return fs.existsSync(this.AUTH_STATE_PATH);
  }

  static clearAuthState(): void {
    if (fs.existsSync(this.AUTH_STATE_PATH)) {
      fs.unlinkSync(this.AUTH_STATE_PATH);
    }
  }
}
