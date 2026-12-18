import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

export default class ReviewSubmission extends BasePage {
  private static readonly REVIEW_SELECTORS = {
    reviewSections: '.review__section',
    authors: '.authors',
    author: '.authors .author',
    fundingList: '.funding .funding__list',
    authorName: '.author__name',
    reviewerList: '.reviewer__list',
    reviewItem: '.review__item',
    editorList: '.editor .editor__list',
  } as const;

  private static readonly TEXT = {
    manuscriptType: 'Manuscript Type',
    fileUpload: 'File Upload',
    manuscriptInformation: 'Manuscript Information',
    authorInformation: 'Author Information',
    reviewerSuggestions: 'Reviewer Suggestions',
    editorPreferences: 'Editor Preferences',
    fundingInformation: 'Funding Information',
    detailsComments: 'Details & Comments',
    conflictOfInterest: 'Conflict of Interest',
    previousSubmissionToThisJournal: 'Previous Submission to This Journal',
    termsAndConditions: 'Terms and conditions',
    preferredReviewer: /^Preferred Reviewers/,
    nonPreferredReviewer: /^Non-Preferred Reviewers/,
  } as const;

  constructor(page: Page) {
    super(page);
  }

  get reviewSection() {
    return this.page.locator(ReviewSubmission.REVIEW_SELECTORS.reviewSections);
  }

  get authors() {
    return this.reviewSection.locator(
      ReviewSubmission.REVIEW_SELECTORS.authors,
    );
  }

  getAuthorByName(name: string) {
    return this.reviewSection
      .locator(ReviewSubmission.REVIEW_SELECTORS.author)
      .filter({ hasText: name })
      .locator(ReviewSubmission.REVIEW_SELECTORS.authorName);
  }

  getFundingList() {
    return this.reviewSection.locator(
      ReviewSubmission.REVIEW_SELECTORS.fundingList,
    );
  }

  getEditorList() {
    return this.reviewSection.locator(
      ReviewSubmission.REVIEW_SELECTORS.editorList,
    );
  }

  getReviewerSuggestionsSection() {
    return this.reviewSection.filter({
      hasText: ReviewSubmission.TEXT.reviewerSuggestions,
    });
  }

  getSectionByName(name: string) {
    return this.reviewSection.filter({ hasText: name });
  }

  getEditorPreferencesSection() {
    return this.reviewSection.filter({
      hasText: ReviewSubmission.TEXT.editorPreferences,
    });
  }

  getPreferredReviewerSection() {
    return this.getReviewerSuggestionsSection()
      .locator(ReviewSubmission.REVIEW_SELECTORS.reviewItem)
      .filter({ hasText: ReviewSubmission.TEXT.preferredReviewer });
  }

  async getPreferredReviewerTexts() {
    return await this.getPreferredReviewerSection()
      .locator(ReviewSubmission.REVIEW_SELECTORS.reviewerList)
      .allTextContents();
  }

  getNonPreferredReviewerSection() {
    return this.getReviewerSuggestionsSection()
      .locator(ReviewSubmission.REVIEW_SELECTORS.reviewItem)
      .filter({ hasText: ReviewSubmission.TEXT.nonPreferredReviewer });
  }

  async getNonPreferredReviewerTexts() {
    return await this.getNonPreferredReviewerSection()
      .locator(ReviewSubmission.REVIEW_SELECTORS.reviewerList)
      .allTextContents();
  }

  async getFunderListTexts() {
    return await this.getFundingList().allTextContents();
  }

  async getEditorListText(isPreferred: boolean) {
    return await this.getEditorList()
      .nth(isPreferred ? 0 : 1)
      .allTextContents();
  }
}
