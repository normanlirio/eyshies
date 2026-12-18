// ManuscriptInfo.ts
import { Page, Locator } from '@playwright/test';
import BaseSection from './BaseSection';
import { RadioForms } from '../../interfaces/RadioForms';
import { TIMEOUTS } from '@/system/constants/test-timeouts';

export class ManuscriptInfo extends BaseSection implements RadioForms {
  private static readonly MANUSCRIPT_INFO_SELECTORS = {
    ...BaseSection.COMMON_SELECTORS,
    dropdownOption: '.multiselect-option',
    // Radio/fieldset selectors for this page
    fieldSet: '.radio-list__fieldset',
    // A radio option is a Reka UI widget, not an input (2026-12-04): the row is
    // `.c-radio`, holding a `button[role="radio"]` and its `<label>`. Clicking
    // the ROW is a no-op — measured — so the click has to land on the label.
    radio: '.c-radio',
    radioLabel: '.c-radio__text',
    // Textarea inside the field group with the given label.
    labeledTextarea: (label: string) => `div[label="${label}"] textarea`,
  } as const;

  private static readonly TEXT = {
    manuscriptInfoHeader: 'Manuscript information',
    specialIssueSelection: 'Select special issue',
    sectionSelection: 'Select section',
    // Field labels used to locate their textareas.
    manuscriptTitleLabel: 'Manuscript Title',
    abstractLabel: 'Abstract',
    defaultDetailsLabel: 'Previous Submission Details',
  } as const;

  constructor(page: Page) {
    super(page);
  }

  // Implement RadioForms interface independently
  getDetailsTextarea(
    label: string = ManuscriptInfo.TEXT.defaultDetailsLabel,
  ): Locator {
    return this.page.locator(
      ManuscriptInfo.MANUSCRIPT_INFO_SELECTORS.labeledTextarea(label),
    );
  }

  getFieldSet(parentField: string): Locator {
    this.logger.info(`Getting field set for "${parentField}"`);
    return this.page
      .locator(ManuscriptInfo.MANUSCRIPT_INFO_SELECTORS.fieldSet)
      .filter({
        hasText: parentField,
      });
  }

  getRadioOptionLocator(parentField: string, optionLabel: string): Locator {
    const fieldSet = this.getFieldSet(parentField);
    return fieldSet.getByRole('radio', { name: optionLabel, exact: true });
  }

  /**
   * Clicks the "No, ..." (decline) option in a radio fieldset WITHOUT depending on
   * its exact wording. Some questions only appear on the revision form (Cover Art
   * Submission), so their copy has never been exercised by a normal submission run
   * — and a hardcoded sentence that doesn't match doesn't fail fast, it waits the
   * full 150s click timeout ("element(s) not found"). Reading the options first
   * lets us pick the plain decline and, when there isn't one, fail immediately
   * with the labels the page actually rendered.
   *
   * "Plain decline" = starts with "No" and doesn't also opt IN to something (the
   * Cover Art list has a second "No..." option that still uploads artwork for the
   * front cover).
   */
  async clickDeclineRadioOption(parentField: string): Promise<void> {
    const options = this.getFieldSet(parentField).locator(
      ManuscriptInfo.MANUSCRIPT_INFO_SELECTORS.radio,
    );
    const labels = (await options.allTextContents()).map((label) =>
      label.replace(/\s+/g, ' ').trim(),
    );
    const index = labels.findIndex(
      (label) => /^no\b/i.test(label) && !/artwork/i.test(label),
    );
    if (index === -1) {
      throw new Error(
        `No decline ("No ...") option found in "${parentField}". ` +
          `Options rendered: ${labels.join(' | ') || '(none)'}`,
      );
    }
    this.logger.action(
      `Clicking decline option "${labels[index]}" in "${parentField}"`,
    );
    await options
      .nth(index)
      .locator(ManuscriptInfo.MANUSCRIPT_INFO_SELECTORS.radioLabel)
      .click();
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
      .locator(ManuscriptInfo.MANUSCRIPT_INFO_SELECTORS.radio)
      .filter({
        hasText: optionLabel,
      })
      .locator(ManuscriptInfo.MANUSCRIPT_INFO_SELECTORS.radioLabel);
    await optionLocator.click();
  }

  async fillSubmissionDetails(
    details: string,
    label: string = ManuscriptInfo.TEXT.defaultDetailsLabel,
  ): Promise<void> {
    this.logger.action(`Filling in "${label}" with: ${details}`);
    await this.getDetailsTextarea(label).fill(details);
  }

  // ManuscriptInfo-specific methods
  get manuscriptTitle(): Locator {
    this.logger.debug('Getting manuscript title locator');
    return this.page.locator(
      ManuscriptInfo.MANUSCRIPT_INFO_SELECTORS.labeledTextarea(
        ManuscriptInfo.TEXT.manuscriptTitleLabel,
      ),
    );
  }

  get abstract(): Locator {
    this.logger.debug('Getting abstract locator');
    return this.page.locator(
      ManuscriptInfo.MANUSCRIPT_INFO_SELECTORS.labeledTextarea(
        ManuscriptInfo.TEXT.abstractLabel,
      ),
    );
  }

  getSpecialIssueSectionDropdown(): Locator {
    return this.page
      .locator(ManuscriptInfo.MANUSCRIPT_INFO_SELECTORS.dropdown)
      .filter({
        hasText: ManuscriptInfo.TEXT.specialIssueSelection,
      });
  }

  getSectionSelectionDropdown(): Locator {
    return this.page
      .locator(ManuscriptInfo.MANUSCRIPT_INFO_SELECTORS.dropdown)
      .filter({
        hasText: ManuscriptInfo.TEXT.sectionSelection,
      });
  }

  /**
   * Whether the journal renders a special-issue picker at all.
   *
   * The field is always declared by the journal-form API, but the app only
   * renders the dropdown when the journal has at least one OPEN special
   * issue — with none, the label and description render and the control does
   * not. Bounded deliberately well under the 150s action timeout: absence is
   * a legitimate state the caller handles, so waiting the full budget for a
   * control that will never appear is pure cost.
   */
  async hasSpecialIssueSectionDropdown(
    timeout = TIMEOUTS.SECTION_VISIBILITY,
  ): Promise<boolean> {
    return this.getSpecialIssueSectionDropdown()
      .first()
      .isVisible({ timeout })
      .catch(() => false);
  }

  async clickSpecialIssueSectionDropdown(): Promise<void> {
    this.logger.action('Clicking special issue section dropdown');
    const dropdown = this.getSpecialIssueSectionDropdown();
    await dropdown.click();
  }

  async clickSectionSelectionDropdown(): Promise<void> {
    this.logger.action('Clicking section selection dropdown');
    const dropdown = this.getSectionSelectionDropdown();
    await dropdown.click();
  }

  async selectSpecialIssueSectionOption(optionText: string): Promise<void> {
    this.logger.action(`Selecting special issue section option: ${optionText}`);

    // A journal with no open special issues renders no picker at all. The
    // field is optional (the form API gives it no validation rule), so the
    // submission completes without it — skip rather than burning the action
    // timeout on a control that is legitimately absent.
    if (!(await this.hasSpecialIssueSectionDropdown())) {
      this.logger.action(
        'No special issue dropdown rendered — the journal has no open special issues, skipping',
      );
      return;
    }

    await this.clickSpecialIssueSectionDropdown();

    // `.multiselect-option` matches every multiselect on the page — including
    // the closed manuscript-type dropdown, whose options are still in the DOM
    // but hidden. Scope to visible options so we only see the special-issue
    // dropdown we just opened.
    const options = this.page.locator(
      `${ManuscriptInfo.MANUSCRIPT_INFO_SELECTORS.dropdownOption}:visible`,
    );
    await options
      .first()
      .waitFor({ state: 'visible', timeout: TIMEOUTS.ELEMENT_VISIBLE });

    const requested = options.filter({ hasText: optionText });
    if (await requested.count()) {
      await requested.first().click();
      return;
    }

    // Special issues rotate on Scholar1, so the configured issue may no longer
    // be offered. Fall back to the first real option (skipping the
    // "Select special issue" placeholder) instead of hard-failing.
    this.logger.action(
      `Special issue "${optionText}" not offered — selecting the first available option instead`,
    );
    await options
      .filter({ hasNotText: ManuscriptInfo.TEXT.specialIssueSelection })
      .first()
      .click();
  }

  async selectSectionSelectionOption(optionText: string): Promise<void> {
    this.logger.action(`Selecting section selection option: ${optionText}`);
    await this.clickSectionSelectionDropdown();
    const option = this.page
      .locator(ManuscriptInfo.MANUSCRIPT_INFO_SELECTORS.dropdownOption)
      .filter({ hasText: optionText });
    await option.click();
  }

  async getManuscriptTitleText(): Promise<string> {
    this.logger.action('Getting manuscript title text');
    return this.manuscriptTitle.inputValue();
  }

  async fillManuscriptTitle(title: string): Promise<void> {
    this.logger.action(`Filling manuscript title: ${title}`);
    await this.manuscriptTitle.fill(title);
  }

  async fillAbstract(abstract: string): Promise<void> {
    this.logger.action(`Filling abstract: ${abstract}`);
    await this.abstract.fill(abstract);
  }

  async clearManuscriptTitle() {
    await this.manuscriptTitle.clear();
  }
}
