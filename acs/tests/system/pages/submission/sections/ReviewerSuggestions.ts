import { Page, Locator } from '@playwright/test';
import BaseSection from './BaseSection';
import { FormFieldInteraction } from '../../interfaces/FormFieldInteraction';
import { logger } from '@/system/utils/logger.instance';
import { AuthorFieldMapping } from '@/system/fixtures/types/types';
export class ReviewerSuggestions
  extends BaseSection
  implements FormFieldInteraction
{
  private static readonly REVIEWER_SELECTORS = {
    ...BaseSection.COMMON_SELECTORS,
    addReviewerBtn: 'button.reviewer-form__add',
    reviewerForm: '.reviewer-form',
    reviewerFormList: '.reviewer-form__list',
    formField: '.form__field', //each row from the author form
    formEntity: '.form-entity',
    formEntityClosed: '.form-entity__header--closed',
    validationEntry: '.validation__entry',
  } as const;

  /**
   * Each input on a reviewer form carries an auto-generated id of the shape
   * `<index>-<field>` (`0-email`, `1-firstname`). Targeting that suffix is the
   * only safe way to reach a field: the special-characters validation message
   * embeds BOTH name labels, so a `.form__field` filtered by the label text goes
   * strict-mode ambiguous the moment that message is on screen. Same trap, and
   * same fix, as Author Information.
   */
  static readonly FIELDS = {
    EMAIL: 'email',
    PHONE: 'phone',
    FIRST_NAME: 'firstname',
    LAST_NAME: 'lastname',
    ORGANIZATION: 'organization',
    DEPARTMENT: 'department',
    REASON: 'reason',
  } as const;

  private static readonly TEXT = {
    reviewerSuggestionsHeader: 'Reviewer Suggestions',
    addReviewerBtn: 'Add Reviewer',
    newReviewer: 'New reviewer',
    saveBtn: 'Save',
  } as const;

  constructor(page: Page) {
    super(page);
    // Clean constructor - no logic!
  }

  get sectionContainer() {
    return this.page
      .locator(ReviewerSuggestions.COMMON_SELECTORS.sectionContainer)
      .filter({
        hasText: ReviewerSuggestions.TEXT.reviewerSuggestionsHeader,
      });
  }

  get reviewerForm(): Locator {
    return this.page.locator(
      ReviewerSuggestions.REVIEWER_SELECTORS.reviewerForm,
    );
  }

  /**
   * returns each row of elements from author information section
   */
  get formField(): Locator {
    return this.page.locator(ReviewerSuggestions.REVIEWER_SELECTORS.formField);
  }

  get reviewerInfoSaveBtn(): Locator {
    return this.sectionContainer.getByRole('button', {
      name: ReviewerSuggestions.TEXT.saveBtn,
    });
  }

  /**
   *
   * @param options
   * @returns Form Entity - the whole form for a single reviewer
   */

  getFormEntity(options?: { reviewerName?: string }): Locator {
    const { reviewerName = ReviewerSuggestions.TEXT.newReviewer } =
      options ?? {};
    this.logger.action(`Getting reviewer form locator ${reviewerName}`);
    return this.page
      .locator(ReviewerSuggestions.REVIEWER_SELECTORS.formEntity)
      .filter({ hasText: reviewerName });
  }

  async getReviewerList(isPreferred: boolean): Promise<string[]> {
    const names = [];

    try {
      const list = await this.getList(isPreferred)
        .locator(ReviewerSuggestions.REVIEWER_SELECTORS.reviewerFormList)
        .textContent();
      const cleanedList = list!.replace('Add Reviewer', '').trim();

      names.push(...(cleanedList.match(/[A-Z][a-z]+ [A-Z][a-z]+/g) || []));
    } catch (error) {
      this.logger.error(`Error getting reviewer list: ${error}`);
    }

    return names;
  }

  getLastAddedReviewer(): Locator {
    return this.page
      .locator(ReviewerSuggestions.REVIEWER_SELECTORS.formEntityClosed)
      .last();
  }

  getReviewerInputFields(field: string, options?: { reviewerName?: string }) {
    const { reviewerName = ReviewerSuggestions.TEXT.newReviewer } =
      options ?? {};
    return this.getFormEntity({ reviewerName: reviewerName })
      .locator(this.formField)
      .filter({ hasText: field })
      .locator(BaseSection.HTML_TAGS.input);
  }

  getFormFieldLocator(
    field: string,
    options?: { reviewerName?: string },
  ): Locator {
    const { reviewerName = ReviewerSuggestions.TEXT.newReviewer } =
      options ?? {};
    return this.getReviewerInputFields(field, { reviewerName });
  }

  async fillFormField(
    field: string,
    value: string,
    options?: { reviewerName?: string },
  ): Promise<void> {
    this.logger.action(`Typing to ${field} field`);
    const { reviewerName = ReviewerSuggestions.TEXT.newReviewer } =
      options ?? {};
    const fieldLocator = this.getFormFieldLocator(field, { reviewerName });
    await this.waitForVisibility(fieldLocator, true);
    await fieldLocator.fill(value);
  }

  async clickActionButton(_action: string = '') {
    await this.clickSaveReviewerButton();
  }

  async clickSaveReviewerButton(isPreferred: boolean = true) {
    this.logger.action('Clicking the save reviewer button');
    await this.getOpenForm(isPreferred)
      .getByRole('button', { name: ReviewerSuggestions.TEXT.saveBtn })
      .click();
  }

  async clickAddReviewer(isPreferred: boolean) {
    logger.info(`Preferred reviewer is ${isPreferred ? 'yes' : 'no'}`);
    await this.getList(isPreferred)
      .locator(ReviewerSuggestions.REVIEWER_SELECTORS.addReviewerBtn)
      .click();
  }

  async addReviewer(isPreferred: boolean, fieldMappings: AuthorFieldMapping) {
    await this.clickAddReviewer(isPreferred);
    for (const [field, value] of Object.entries(fieldMappings)) {
      await this.fillFormField(field, value);
    }
    await this.clickSaveReviewerButton(isPreferred);
    await this.getFormEntity().waitFor({ state: 'hidden' });
  }

  /**
   * The wrapper around one reviewer list and its "Add Reviewer" button.
   *
   * The regexes are anchored on purpose: "Non-Preferred Reviewers" CONTAINS
   * "Preferred Reviewers", so an unanchored match would resolve to both lists.
   */
  getList(isPreferred: boolean): Locator {
    return this.reviewerForm.filter({
      hasText: isPreferred
        ? /^Preferred Reviewers/
        : /^Non-Preferred Reviewers/,
    });
  }

  /**
   * The one reviewer form that is currently open for editing in this list.
   *
   * A saved reviewer collapses to a header with no inputs and no action
   * buttons, so "the entity that still has a Cancel/Delete/Save row" is the
   * open one — true both for a brand-new reviewer and for one being edited,
   * which an index or a "New Reviewer" heading match would not be.
   */
  getOpenForm(isPreferred: boolean): Locator {
    return this.getList(isPreferred)
      .locator(ReviewerSuggestions.REVIEWER_SELECTORS.formEntity)
      .filter({ has: this.page.locator('.form__actions') });
  }

  /** One field row of the open form, located by its input's id suffix. */
  getOpenFormField(isPreferred: boolean, field: string): Locator {
    return this.getOpenForm(isPreferred)
      .locator(ReviewerSuggestions.REVIEWER_SELECTORS.formField)
      .filter({ has: this.page.locator(`[id$="-${field}"]`) });
  }

  /** The input (or textarea, for Reason) of one field on the open form. */
  getOpenFormInput(isPreferred: boolean, field: string): Locator {
    return this.getOpenFormField(isPreferred, field).locator(
      `[id$="-${field}"]`,
    );
  }

  /**
   * The validation messages shown under one field of the open form.
   *
   * Assert these with `toBeVisible()`, never on text alone — the form renders
   * more than one rule per field (an empty name reports both "Enter First or
   * Given Name" AND the special-characters message).
   */
  getOpenFormValidationError(
    isPreferred: boolean,
    field: string,
    message: string | RegExp,
  ): Locator {
    return this.getOpenFormField(isPreferred, field)
      .locator(ReviewerSuggestions.REVIEWER_SELECTORS.validationEntry)
      .filter({ hasText: message });
  }

  async fillOpenFormField(
    isPreferred: boolean,
    field: string,
    value: string,
  ): Promise<void> {
    this.logger.action(`Typing "${value}" into the reviewer ${field} field`);
    await this.getOpenFormInput(isPreferred, field).fill(value);
  }

  /**
   * Every SAVED reviewer in one list, i.e. the cards that have collapsed to a
   * header.
   *
   * Prefer this to `getReviewerList()` when a form may still be open:
   * that helper scrapes the list's text with a "Firstname Lastname" regex, and
   * an open form hands it "New Reviewer", "Given Name", "Enter First" and the
   * rest of its own labels as if they were reviewers.
   */
  getSavedReviewers(isPreferred: boolean): Locator {
    return this.getList(isPreferred)
      .locator(ReviewerSuggestions.REVIEWER_SELECTORS.formEntity)
      .filter({
        has: this.page.locator(
          ReviewerSuggestions.REVIEWER_SELECTORS.formEntityClosed,
        ),
      });
  }

  /** A saved (collapsed) reviewer card, found by the name on its header. */
  getSavedReviewer(isPreferred: boolean, name: string): Locator {
    return this.getList(isPreferred)
      .locator(ReviewerSuggestions.REVIEWER_SELECTORS.formEntity)
      .filter({ hasText: name });
  }

  async clickEditSavedReviewer(isPreferred: boolean, name: string) {
    this.logger.action(`Editing reviewer ${name}`);
    await this.getSavedReviewer(isPreferred, name)
      .getByRole('button', { name: `Edit ${name}` })
      .click();
  }

  async clickDeleteSavedReviewer(isPreferred: boolean, name: string) {
    this.logger.action(`Deleting reviewer ${name}`);
    await this.getSavedReviewer(isPreferred, name)
      .getByRole('button', { name: `Delete ${name}` })
      .click();
  }

  async clickCancelOpenForm(isPreferred: boolean) {
    this.logger.action('Cancelling the open reviewer form');
    await this.getOpenForm(isPreferred)
      .getByRole('button', { name: /^Cancel editing reviewer/ })
      .click();
  }

  /**
   * Fills the open form and clicks Save WITHOUT waiting for it to close.
   *
   * `addReviewer()` waits for the form to disappear, which is right for a
   * reviewer that saves and wrong for every test that expects the save to be
   * refused — there the form stays open with its validation showing.
   */
  async saveOpenForm(
    isPreferred: boolean,
    fields: Record<string, string>,
  ): Promise<void> {
    for (const [field, value] of Object.entries(fields)) {
      await this.fillOpenFormField(isPreferred, field, value);
    }
    await this.clickSaveReviewerButton(isPreferred);
  }
}
