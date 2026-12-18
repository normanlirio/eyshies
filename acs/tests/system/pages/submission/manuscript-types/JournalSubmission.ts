import { Page, Locator } from '@playwright/test';
import { logger } from '../../../utils/logger.instance';
import { SideNavMenu } from '../sections/SideNavMenu';
import Modal from '../../Modal';

export class JournalSubmission {
  private static readonly SELECTORS = {
    completeSubmissionForm: '.form-receipt',
    saveSubmissionBtn: 'button[class*="save-draft"]',
    returnToFormBtn: 'button[class*="button--prev"]',
    submitManuscript: 'button[class*="button--submit"]',
    submissionFormButtons: '.form-group__buttons-section button',
    formItem: '.form-receipt__item',
  } as const;

  private static readonly DEFAULTS = {
    reviewSubmissionText: 'Review Submission',
  } as const;

  private readonly page: Page;
  private readonly logger = logger;
  private _sideNav?: SideNavMenu;
  private _modal?: Modal;

  constructor(page: Page) {
    this.page = page;
  }

  protected get sideNav(): SideNavMenu {
    if (!this._sideNav) {
      this._sideNav = new SideNavMenu(this.page);
    }
    return this._sideNav;
  }

  protected get modal(): Modal {
    if (!this._modal) {
      this._modal = new Modal(this.page);
    }
    return this._modal;
  }

  get submissionFormContainer(): Locator {
    return this.page.locator(
      JournalSubmission.SELECTORS.completeSubmissionForm,
    );
  }

  get saveSubmissionButton(): Locator {
    return this.page.locator(JournalSubmission.SELECTORS.saveSubmissionBtn);
  }

  get returnToFormButton(): Locator {
    return this.page.locator(JournalSubmission.SELECTORS.returnToFormBtn);
  }

  get submitManuscriptButton(): Locator {
    return this.page.locator(JournalSubmission.SELECTORS.submitManuscript);
  }

  async getFormItemTexts(): Promise<string[]> {
    this.logger.debug('Getting all form item texts from submission receipt');
    const texts = await this.page
      .locator(JournalSubmission.SELECTORS.formItem)
      .allTextContents();
    // Scholar1 renders an empty comment node inside the author role label,
    // leaving stray whitespace (e.g. "(Corresponding Author  )"). Collapse
    // runs of whitespace and trim spaces hugging parentheses so receipt
    // comparisons stay stable.
    return texts.map((text) =>
      text
        .replace(/\s+/g, ' ')
        .replace(/\(\s+/g, '(')
        .replace(/\s+\)/g, ')')
        .trim(),
    );
  }

  /**
   * Get the modal instance for direct access if needed
   */
  getModal(): Modal {
    return this.modal;
  }

  // Side navigation methods
  getAllSideNavTexts() {
    return this.sideNav.getAllNavItems();
  }

  getVisibleSideNavTexts() {
    return this.sideNav.getVisibleNavItems();
  }

  getSideNavTexts() {
    return this.sideNav.getVisibleNavItems();
  }

  /**
   * Click the save submission button
   */
  async clickSaveSubmissionButton(): Promise<void> {
    this.logger.action('Clicking save submission button');
    await this.saveSubmissionButton.click();
    this.logger.info('Submission saved successfully');
  }

  async clickReturnToFormButton(): Promise<void> {
    this.logger.action('Clicking return to form button');
    await this.returnToFormButton.click();
    this.logger.info('Returned to submission form');
  }

  async clickSubmitManuscriptButton(): Promise<void> {
    this.logger.action('Clicking submit manuscript button');
    await this.submitManuscriptButton.click();
    this.logger.info('Submit manuscript button clicked');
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
        logger.info(`errorMessage is ${errorMessage}`);
        if (
          errorMessage.toLowerCase().includes('timeout') &&
          retryCount <= maxRetries
        ) {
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

  async clickReviewSubmission(): Promise<void> {
    this.logger.action('Clicking Review Submission button');
    await this.page
      .locator(JournalSubmission.SELECTORS.submissionFormButtons)
      .filter({ hasText: JournalSubmission.DEFAULTS.reviewSubmissionText })
      .click({ force: true });
    this.logger.info('Review Submission button clicked');
  }

  /**
   * Click the return home button in the modal
   */
  async returnHome(): Promise<void> {
    this.logger.action('Clicking return home button in modal');
    await this.modal.clickReturnHomeBtn();
    this.logger.info('Returned to home page');
  }
}
