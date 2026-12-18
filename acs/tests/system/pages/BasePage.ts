import { Page, Locator } from '@playwright/test';
import Header from './Header';
import { logger } from '../utils/logger.instance';

export class BasePage {
  // Selectors
  private static readonly SELECTORS = {
    loader: '.loader-animation',
    // The "Demographic Data Collection" modal the app raises on the dashboard.
    demographicModal: '.missing-data',
    // The danger toast the app raises when a draft save fails. Scoped to the
    // dialog role because that is the one that covers the page: a rejected
    // filetype renders its own `.user-feedback--danger` INSIDE an upload
    // field, and that one blocks nothing and is asserted on by the File Upload
    // regression tests.
    draftSaveErrorToast: '.user-feedback--danger[role="alertdialog"]',
  } as const;

  // Named MODAL_TEXT, not TEXT: several subclasses declare their own private
  // static TEXT, and TypeScript rejects a private member redeclared in both.
  private static readonly MODAL_TEXT = {
    // Dismisses that modal WITHOUT recording an answer. Never click its "Save
    // Choice" — the modal says a saved choice is never prompted for again, so
    // that would permanently silence it on the shared automation account.
    askMeLater: 'Ask Me Later',
    // Accessible name of the X button on a feedback toast.
    closeFeedback: 'close feedback component',
  } as const;

  private static readonly TIMEOUTS = {
    loaderAttached: 50000,
    // Short on purpose: the toast is already on screen when the handler runs,
    // so this only covers its close animation.
    toastDismissed: 5000,
  } as const;

  protected readonly page: Page;

  private readonly header: Header;

  private readonly loader: Locator;

  private readonly demographicAskMeLater: Locator;

  private readonly draftSaveErrorToast: Locator;

  protected readonly logger = logger;

  constructor(page: Page) {
    this.page = page;
    this.header = new Header(page);
    this.loader = page.locator(BasePage.SELECTORS.loader).first();
    this.demographicAskMeLater = page
      .locator(BasePage.SELECTORS.demographicModal)
      .getByRole('button', { name: BasePage.MODAL_TEXT.askMeLater });
    this.draftSaveErrorToast = page
      .locator(BasePage.SELECTORS.draftSaveErrorToast)
      .first();
  }

  /**
   * Dismisses the "Demographic Data Collection" modal whenever it appears.
   *
   * The app raises it some time AFTER login, and its full-page
   * `.modal__overlay` eats every click underneath ("subtree intercepts pointer
   * events" until the test times out). Timing is unpredictable, so this is a
   * locator handler, not a one-shot check — register it once per test, right
   * after the page is created.
   */
  async dismissDemographicPromptWhenShown() {
    await this.page.addLocatorHandler(
      this.demographicAskMeLater,
      async (askMeLater) => {
        this.logger.action('Dismissing the Demographic Data Collection modal');
        await askMeLater.click();
      },
    );
  }

  /**
   * Closes the draft-save error toast whenever it appears.
   *
   * Automated logins never complete the PKCE exchange, so a draft save on the
   * submission form can come back 403 and raise "Something went wrong while
   * trying to save your data." That toast is an `aria-modal` alertdialog
   * covering the page, so the NEXT click — on a dropdown, a radio, anything —
   * burns its full 150s timeout with `user-feedback--danger … intercepts
   * pointer events` in the call log.
   *
   * A draft save fires on almost every field change, so the toast comes back
   * again and again: this is a locator handler, not a one-shot dismissal.
   * Register it once per test, right after the submission form is open.
   *
   * `noWaitAfter` is set because the handler does its own bounded wait. Without
   * it Playwright insists the toast is gone before resuming the action, and a
   * fresh draft save inside that window fails the action with a framework error
   * instead of simply being handled as the next toast.
   */
  async dismissDraftSaveErrorWhenShown() {
    await this.page.addLocatorHandler(
      this.draftSaveErrorToast,
      async (toast) => {
        this.logger.action('Dismissing the draft-save error toast');
        const close = toast.getByRole('button', {
          name: BasePage.MODAL_TEXT.closeFeedback,
        });
        if (await close.isVisible().catch(() => false)) {
          await close.click().catch(() => {});
        } else {
          await this.page.keyboard.press('Escape');
        }
        await toast
          .waitFor({
            state: 'hidden',
            timeout: BasePage.TIMEOUTS.toastDismissed,
          })
          .catch(() => {});
      },
      { noWaitAfter: true },
    );
  }

  // Navigation actions
  async navigateTo(url: string) {
    const response = await this.page.goto(url);
    if (response?.status() === 403) {
      throw new Error('AZURE_403_FORBIDDEN');
    }
  }

  // Header delegation methods
  async clickProfile() {
    await this.header.clickProfile();
  }

  async clickJournals() {
    await this.header.clickJournals();
  }

  async clickHome() {
    await this.header.clickHome();
  }

  async logout() {
    await this.header.logout();
  }

  /** The header's profile avatar — present only while signed in. */
  getProfileAvatar() {
    return this.header.getProfileAvatar();
  }

  async selectRole(role: string) {
    await this.header.selectRole(role);
  }

  // Utility actions
  async waitFor(element: Locator, timeout: number) {
    await element.waitFor({ state: 'visible', timeout: timeout });
  }

  async waitForLoader(show: boolean) {
    const isDisplayed = show ? 'visible' : 'hidden';
    await this.loader.waitFor({
      state: isDisplayed,
      timeout: BasePage.TIMEOUTS.loaderAttached,
    });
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
        this.logger.action(
          `Waiting for API response: ${urlPattern} (attempt ${retryCount + 1}/${maxRetries + 1})`,
        );
        await this.page.waitForResponse(
          (response) => response.url().includes(urlPattern),
          { timeout },
        );
        this.logger.info(`API response received: ${urlPattern}`);
        return; // Success
      } catch (error) {
        retryCount++;
        const errorMessage =
          error instanceof Error ? error.message : String(error);

        if (errorMessage.includes('timeout') && retryCount <= maxRetries) {
          this.logger.warn(
            `API response timeout for ${urlPattern}, refreshing page and retrying...`,
          );
          await this.page.reload({
            waitUntil: 'domcontentloaded',
            timeout: 30000,
          });
          // Continue to next iteration
        } else {
          throw new Error(
            `Failed to receive API response for ${urlPattern} after ${retryCount} attempts: ${errorMessage}`,
          );
        }
      }
    }
  }

}
