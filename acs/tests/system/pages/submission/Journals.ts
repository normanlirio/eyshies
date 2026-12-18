import { Page, Locator } from '@playwright/test';
import { BasePage } from '../BasePage';

export default class Journals extends BasePage {
  private static readonly JOURNALS_SELECTORS = {
    // Search
    searchJournals: 'input[placeholder="Search Journals"]',

    // List elements
    list: '.list',
    orderedList: 'ol',
    listItem: 'li',

    // Journal card
    journalAction: '.journal__action',
  } as const;

  // Locator instances
  private readonly searchJournals: Locator;
  private readonly journalCard: Locator;

  constructor(page: Page) {
    super(page);
    this.searchJournals = page.locator(
      Journals.JOURNALS_SELECTORS.searchJournals,
    );
    this.journalCard = page
      .locator(Journals.JOURNALS_SELECTORS.list)
      .filter({ has: page.locator(Journals.JOURNALS_SELECTORS.orderedList) })
      .locator(Journals.JOURNALS_SELECTORS.listItem);
  }

  // Actions
  async searchJournal(query: string) {
    await this.searchJournals.fill(query);
  }

  async selectJournal(journal: string) {
    await this.journalCard
      .filter({ hasText: journal })
      .locator(Journals.JOURNALS_SELECTORS.journalAction)
      .click();
  }
}
