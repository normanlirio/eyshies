import { expect, Locator, Page } from '@playwright/test';
import { logger } from '../../utils/logger.instance';

/**
 * The "Transfer Your Manuscript Submission" modal, opened by "Respond to Offer".
 *
 * Two traps drive the code below:
 *  - Offered journals are CARDS, not radios. Clicking one adds `.selected`,
 *    which enables "Transfer Submission". Each card also holds a link-styled
 *    button with the same name that opens journal details — click the card.
 *  - The modal shell renders before its cards, so waitForOpen waits for a card.
 */
export default class TransferOfferModal {
  private static readonly SELECTORS = {
    content: '.modal__content',
    journalCard: '.venue.card',
  } as const;

  private static readonly BUTTON_NAMES = {
    transferSubmission: 'Transfer Submission',
    decline: 'Decline',
    cancel: 'Cancel',
  } as const;

  private static readonly TEXT = {
    title: 'Transfer Your Manuscript Submission',
  } as const;

  private readonly page: Page;
  private readonly logger = logger;

  constructor(page: Page) {
    this.page = page;
  }

  get content(): Locator {
    return this.page.locator(TransferOfferModal.SELECTORS.content);
  }

  get title(): Locator {
    return this.content.getByRole('heading', {
      name: TransferOfferModal.TEXT.title,
      exact: true,
    });
  }

  get transferSubmissionBtn(): Locator {
    return this.content.getByRole('button', {
      name: TransferOfferModal.BUTTON_NAMES.transferSubmission,
      exact: true,
    });
  }

  get declineBtn(): Locator {
    return this.content.getByRole('button', {
      name: TransferOfferModal.BUTTON_NAMES.decline,
      exact: true,
    });
  }

  /** The card for one offered journal, e.g. "The Journal of Organic Chemistry". */
  private journalCard(journalTitle: string): Locator {
    return this.content
      .locator(TransferOfferModal.SELECTORS.journalCard)
      .filter({ hasText: journalTitle })
      .first();
  }

  /** The journals this offer lists, in the order the modal shows them. */
  async getOfferedJournals(): Promise<string[]> {
    return this.content
      .locator(TransferOfferModal.SELECTORS.journalCard)
      .locator('.venue__headline')
      .allInnerTexts();
  }

  /** Waits for the modal AND its journal cards to render. */
  async waitForOpen(timeout = 30000): Promise<void> {
    await this.title.waitFor({ state: 'visible', timeout });
    await this.content
      .locator(TransferOfferModal.SELECTORS.journalCard)
      .first()
      .waitFor({ state: 'visible', timeout });
  }

  /**
   * Picks one of the offered journals. Confirms the pick by waiting for
   * "Transfer Submission" to become enabled — a click that lands on the journal
   * card's details link instead of the card leaves it disabled, and failing here
   * says so plainly rather than hanging on the next click.
   */
  async selectJournal(journalTitle: string): Promise<void> {
    this.logger.action(`Selecting transfer target: ${journalTitle}`);
    await this.journalCard(journalTitle).click();
    await expect(
      this.transferSubmissionBtn,
      `"${journalTitle}" is not the selected transfer target — "Transfer Submission" stayed disabled`,
    ).toBeEnabled({ timeout: 10000 });
  }

  /** Selects the target journal, confirms, and waits for the modal to close. */
  async transferTo(journalTitle: string): Promise<void> {
    await this.waitForOpen();
    await this.selectJournal(journalTitle);
    await this.transferSubmissionBtn.click();
    await this.content.waitFor({ state: 'hidden', timeout: 60000 });
    this.logger.action(`Transfer submitted to: ${journalTitle}`);
  }
}
