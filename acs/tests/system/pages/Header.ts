import { Page, Locator } from '@playwright/test';
import { logger } from '../utils/logger.instance';

export default class Header {
  private static readonly SELECTORS = {
    // Navigation
    siteNav: 'nav.site-nav',

    // Profile
    profileArea: 'div.profile-area',
    avatar: '.profile-area button .avatar',

    // Log out — the profile dropdown item, then the confirmation modal's button.
    // Both are named "Log Out", so each is scoped to its own container.
    profileNavLink: '.profile-nav__link',
    confirmModalActions: '.confirm-modal__actions',
  } as const;

  private static readonly TEXT = {
    home: 'Home',
    journals: 'Journals',
    logOut: 'Log Out',
  } as const;

  private static readonly ROLES = {
    button: 'button' as const,
  } as const;

  // Page instance
  private readonly page: Page;

  // Locator instances
  private readonly home: Locator;
  private readonly journals: Locator;
  private readonly roleSelector: Locator;
  private readonly profile: Locator;
  private readonly logOutMenuItem: Locator;
  private readonly logOutConfirmBtn: Locator;
  private readonly logger = logger;

  constructor(page: Page) {
    this.page = page;
    this.home = page
      .locator(Header.SELECTORS.siteNav)
      .filter({ hasText: Header.TEXT.home });
    this.journals = page
      .locator(Header.SELECTORS.siteNav)
      .filter({ hasText: Header.TEXT.journals });
    this.roleSelector = page.locator(Header.SELECTORS.profileArea);
    this.profile = page.locator(Header.SELECTORS.avatar);
    this.logOutMenuItem = page
      .locator(Header.SELECTORS.profileNavLink)
      .filter({ hasText: Header.TEXT.logOut });
    this.logOutConfirmBtn = page
      .locator(Header.SELECTORS.confirmModalActions)
      .getByRole(Header.ROLES.button, { name: Header.TEXT.logOut });
  }

  // Actions
  async selectRole(role: string) {
    this.logger.action(`Selecting role: ${role}`);
    await this.roleSelector
      .getByRole(Header.ROLES.button, { name: role })
      .click();
  }

  async clickProfile() {
    await this.profile.click();
  }

  /**
   * The profile avatar, which only renders for a signed-in user.
   *
   * Exposed so a caller can tell "signed in" from "signed out" by what the
   * header shows, rather than by guessing from the URL — /app/home serves both
   * states (see the 2026-09-02 "Select Your Role" gotcha).
   */
  getProfileAvatar(): Locator {
    return this.profile;
  }

  /**
   * Logs the current user out: open the profile dropdown, click "Log Out",
   * then confirm in the "Are you sure you want to log out?" modal.
   *
   * The dropdown closes if anything else touches the page in between, so the
   * three clicks stay together in one method.
   */
  async logout() {
    this.logger.action('Logging out via the profile menu');
    await this.clickProfile();
    await this.logOutMenuItem.click();
    // dispatchEvent, not click(): the confirmation modal renders BELOW the
    // dashboard's own content in the stacking order, so whatever the page is
    // drawing at that moment sits on top of this button and eats the click —
    // seen as "`.loader-animation ...` / `.missing-data ...` subtree intercepts
    // pointer events", retried until the 150s test timeout. Waiting it out is
    // not an option: the author dashboard carries ~480 `.loader-animation`
    // elements and at least one is still visible after 60s (measured against
    // publishprep), so there is no "loading finished" moment to wait for. The
    // button resolves correctly and is visible, enabled and stable — only the
    // hit test fails — so send the click straight to it and skip hit-testing.
    await this.logOutConfirmBtn.dispatchEvent('click');
  }

  async clickJournals() {
    await this.journals.click();
  }

  /**
   * Wait for a specific API response with retry on timeout
   * @param urlPattern - URL pattern to match (can be partial URL)
   * @param timeout - Timeout in milliseconds (default: 30000)
   * @param maxRetries - Maximum number of retries (default: 2)
   */
  async waitForApiResponse(
    urlPattern: string,
    timeout: number = 30000,
    maxRetries: number = 2,
  ): Promise<void> {
    let retryCount = 0;
    
    while (retryCount <= maxRetries) {
      try {
        this.logger.action(`Waiting for API response: ${urlPattern} (attempt ${retryCount + 1}/${maxRetries + 1})`);
        await this.page.waitForResponse(
          (response) => response.url().includes(urlPattern),
          { timeout },
        );
        this.logger.info(`API response received: ${urlPattern}`);
        return; // Success
      } catch (error) {
        retryCount++;
        const errorMessage = error instanceof Error ? error.message : String(error);
        
        if (errorMessage.includes('timeout') && retryCount <= maxRetries) {
          this.logger.warn(`API response timeout for ${urlPattern}, refreshing page and retrying...`);
          await this.page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
          // Continue to next iteration
        } else {
          throw new Error(`Failed to receive API response for ${urlPattern} after ${retryCount} attempts: ${errorMessage}`);
        }
      }
    }
  }

  async clickHome() {
    await this.home.click();
  }
}
