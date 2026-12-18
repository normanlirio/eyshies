import { Page } from '@playwright/test';

export class EditorialReview {
  private static readonly SELECTORS = {
    submissionType: '.submission-type .text',
    mscTitle: 'h1.title',
    sections: '.section',
    authorSection: '.author-section',
    contentSections: '.content-section',
    authorFullName: '.user',
    authorEmailLink: 'a',
    personList: '.person-list li',
  } as const;

  private static readonly TEXT = {
    correspondingAuthor: 'Corresponding Author',
    coAuthor: 'Co-Authors',
    submittingAgent: 'Submitting Agent',
    requestedReviewers: 'Requested Reviewers',
    // Anchored so it doesn't also match "Non-Preferred Editors".
    preferredEditors: /^Preferred Editors/,
    nonPreferredEditors: 'Non-Preferred Editors',
    fundingInformation: 'Funding Information',
  } as const;

  constructor(private page: Page) {}

  /**
   * Collapses runs of whitespace to a single space.
   *
   * The editor API hands out names with stray inner spaces (e.g. the AM pool's
   * "Sing Yian  Chew"), and Scholar1 renders that raw text — while the suite's
   * own `display` value is already collapsed by `formatEditors()`. The browser
   * paints both identically, so compare them the same way.
   */
  private static normalize(text: string | undefined | null): string {
    return (text ?? '').replace(/\s+/g, ' ').trim();
  }

  get submissionType() {
    return this.page.locator(EditorialReview.SELECTORS.submissionType);
  }

  get mscTitle() {
    return this.page.locator(EditorialReview.SELECTORS.mscTitle);
  }

  get sections() {
    return this.page.locator(EditorialReview.SELECTORS.sections);
  }

  get authorSection() {
    return this.page.locator(EditorialReview.SELECTORS.authorSection);
  }

  get contentSections() {
    return this.page.locator(EditorialReview.SELECTORS.contentSections);
  }

  async getCorrespondingAuthorFullName() {
    const text = await this.authorSection
      .filter({
        hasText: EditorialReview.TEXT.correspondingAuthor,
      })
      .locator(EditorialReview.SELECTORS.authorFullName)
      .evaluate((el) => el.childNodes[0].textContent);
    return EditorialReview.normalize(text);
  }

  get correspondingAuthorEmail() {
    return this.authorSection
      .filter({
        hasText: EditorialReview.TEXT.correspondingAuthor,
      })
      .locator(EditorialReview.SELECTORS.authorEmailLink);
  }

  get coAuthors() {
    return this.authorSection
      .filter({
        hasText: EditorialReview.TEXT.coAuthor,
      })
      .all();
  }

  async getCoAuthorByName(name: string) {
    const text = await this.authorSection
      .filter({
        hasText: EditorialReview.TEXT.coAuthor,
      })
      .locator(EditorialReview.SELECTORS.authorFullName)
      .filter({ hasText: name })
      .evaluate((el) => el.childNodes[0].textContent);
    return EditorialReview.normalize(text);
  }

  async getSubmittingAgent() {
    const text = await this.authorSection
      .filter({
        hasText: EditorialReview.TEXT.submittingAgent,
      })
      .locator(EditorialReview.SELECTORS.authorFullName)
      .evaluate((el) => el.childNodes[0].textContent);
    return EditorialReview.normalize(text);
  }

  async getRequestedReviewers() {
    const names = await this.sections
      .filter({
        hasText: EditorialReview.TEXT.requestedReviewers,
      })
      .locator(EditorialReview.SELECTORS.personList)
      .evaluateAll((els) =>
        els.map((el) => el.childNodes[0].textContent ?? ''),
      );
    return names.map(EditorialReview.normalize);
  }

  async getPreferredEditors() {
    const names = await this.sections
      .filter({
        hasText: EditorialReview.TEXT.preferredEditors,
      })
      .locator(EditorialReview.SELECTORS.personList)
      .evaluateAll((els) =>
        els.map((el) => el.childNodes[0].textContent ?? ''),
      );
    return names.map(EditorialReview.normalize);
  }

  async getNonPreferredEditors() {
    const names = await this.sections
      .filter({
        hasText: EditorialReview.TEXT.nonPreferredEditors,
      })
      .locator(EditorialReview.SELECTORS.personList)
      .evaluateAll((els) =>
        els.map((el) => el.childNodes[0].textContent ?? ''),
      );
    return names.map(EditorialReview.normalize);
  }

  get fundingInformation() {
    return this.authorSection.filter({
      hasText: EditorialReview.TEXT.fundingInformation,
    });
  }
}
