import { Page, Locator } from '@playwright/test';
import BaseSection from './BaseSection';
import { RadioForms } from '../../interfaces/RadioForms';

export class DetailsComments extends BaseSection implements RadioForms {
  static readonly DETAILS_COMMENTS_SELECTORS = {
    fieldSet: '.radio-list__fieldset',
    // A radio option is a Reka UI widget, not an input (2026-12-04): the row is
    // `.c-radio`, holding a `button[role="radio"]` and its `<label>`. Clicking
    // the ROW is a no-op — measured — so the click has to land on the label.
    radio: '.c-radio',
    radioLabel: '.c-radio__text',
    // Textarea inside the field group with the given label.
    labeledTextarea: (label: string) => `div[label="${label}"] textarea`,
    validationEntry: '.validation__entry',
  } as const;

  private static readonly TEXT = {
    defaultDetailsLabel: 'Previous Submission Details',
  } as const;

  constructor(page: Page) {
    super(page);
    // Clean constructor - no logic!
  }

  getDetailsTextarea(
    label: string = DetailsComments.TEXT.defaultDetailsLabel,
  ): Locator {
    return this.page.locator(
      DetailsComments.DETAILS_COMMENTS_SELECTORS.labeledTextarea(label),
    );
  }

  getFieldSet(parentField: string): Locator {
    this.logger.info(`Getting field set for "${parentField}"`);
    return this.page
      .locator(DetailsComments.DETAILS_COMMENTS_SELECTORS.fieldSet)
      .filter({
        hasText: parentField,
      });
  }

  getRadioOptionLocator(parentField: string, optionLabel: string): Locator {
    const fieldSet = this.getFieldSet(parentField);
    return fieldSet.getByRole('radio', { name: optionLabel, exact: true });
  }

  async clickRadioOption(
    parentField: string,
    optionLabel: string,
  ): Promise<void> {
    if (!parentField || !optionLabel) {
      throw new Error(
        `Invalid parameters: parentField="${parentField}", optionLabel="${optionLabel}"`,
      );
    }
    const fieldSet = this.getFieldSet(parentField);
    this.logger.action(
      `Clicking radio option "${optionLabel}" in "${parentField}"`,
    );
    const optionLocator = fieldSet
      .locator(DetailsComments.DETAILS_COMMENTS_SELECTORS.radio)
      .filter({
        hasText: optionLabel,
      })
      .locator(DetailsComments.DETAILS_COMMENTS_SELECTORS.radioLabel);
    await optionLocator.click();
  }

  /**
   * The field's blocking validation message ("Required"). Every message in this
   * section is pre-rendered hidden until Review Submission flags it, so assert
   * with `toBeVisible()` — matching the text alone passes against the hidden
   * node and proves nothing.
   */
  getFieldValidationError(parentField: string): Locator {
    return this.getFieldSet(parentField).locator(
      DetailsComments.DETAILS_COMMENTS_SELECTORS.validationEntry,
    );
  }

  async fillSubmissionDetails(
    details: string,
    label: string = DetailsComments.TEXT.defaultDetailsLabel,
  ): Promise<void> {
    this.logger.action(`Filling in "${label}" with: ${details}`);
    await this.getDetailsTextarea(label).fill(details);
  }
}
