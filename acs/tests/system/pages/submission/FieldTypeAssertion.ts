import { JournalData } from '@/system/fixtures/types/types';
import { FieldVisibilityConfig } from '@/system/fixtures/types/interfaces';
import { Page, Locator, expect } from '@playwright/test';
import { logger } from '@/system/utils/logger.instance';

export class FieldTypeAssertion {
  static readonly SELECTORS: Record<string, string | null> = {
    // The design system renamed this class `.textarea` -> `.c-textarea__field`
    // (2026-12-15), the same refresh that replaced the radio/checkbox inputs
    // below. Match the TAG instead: a `textarea` inside the section is what
    // "a multiline text field renders here" actually means, and the tag cannot
    // be renamed out from under us the way the vendor's class just was.
    MultilineTextField: 'textarea',
    DropdownField: 'div.multiselect-wrapper',
    FileUploadField: 'div.form-file__result[role="button"]',
    // Radios and checkboxes are Reka UI buttons, NOT inputs (2026-12-04). The
    // only `input[type=radio|checkbox]` left on the form is a visually hidden
    // one carrying the form value, with no class at all — so the old
    // `.radio__input` / `.checkbox__input` selectors match nothing. Match on
    // the ARIA role, which survived the rewrite; the `c-radio__button` /
    // `c-checkbox__box` classes are the vendor's and can be renamed again.
    RadioField: 'button[role="radio"]',
    CheckboxSingleField: 'button[role="checkbox"]',
    EditorField: 'div.vue-select[role="combobox"][aria-haspopup="listbox"]',
    ReviewerSelectionField: 'div.reviewer-form',
    AuthorSelectionField: 'div.author-form',
    FundingField: 'div.fundings',
    ReviewField: null, // no assertable DOM element — skip
  };

  // Selectors used to locate a section (fieldset) by its legend text.
  static readonly SECTION_SELECTORS = {
    sectionContainer: '.form-fieldset',
    legend: 'legend',
  } as const;

  private readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  getSectionLocator(sectionName: string): Locator {
    return this.page
      .locator(FieldTypeAssertion.SECTION_SELECTORS.sectionContainer)
      .filter({
        has: this.page
          .locator(FieldTypeAssertion.SECTION_SELECTORS.legend)
          .filter({ hasText: sectionName }),
      });
  }

  // Fields that only appear after user interaction (e.g. clicking Yes on a radio)
  static readonly INTERACTION_REQUIRED_FIELDS = new Set([
    'conflict_of_interest_details',
    'previous_submission_details',
    'ccdc_deposition_numbers',
    'dataset_doi',
  ]);

  static readonly FIELD_CONFIG_MAP: Record<string, (c: FieldVisibilityConfig) => boolean> = {
    abstract: (c) => c.hasAbstract,
    section: (c) => c.hasSectionSelection,
    special_issue: (c) => c.hasSpecialIssueSelection,
    conflict_of_interest: (c) => c.fieldsToFill?.conflictOfInterest ?? false,
    // cif_data_collection: controlled by hasCIF (JA) or hasManuscriptInfoRadioForms (JO/OL)
    cif_data_collection: (c) => c.hasCIF ?? c.hasManuscriptInfoRadioForms ?? false,
    data_availability_statement: (c) => c.hasManuscriptInfoRadioForms ?? false,
    primary_research_data: (c) => c.hasManuscriptInfoRadioForms ?? false,
  };

  /**
   * A dropdown the app will not render because it has nothing to offer.
   *
   * The journal-form API keeps declaring a DropdownField long after every one
   * of its options has been retired — special issues in particular rotate, and
   * a journal between issues has all of them flagged `isHidden`. The app
   * renders such a field's label and description but no control, so asserting
   * the control is asserting against the data rather than the app.
   */
  private static isEmptyDropdown(field: {
    type: string;
    data?: { options?: Array<{ isHidden?: boolean }> };
  }): boolean {
    if (field.type !== 'DropdownField') return false;
    const options = field.data?.options;
    // No `options` key at all means the field is populated some other way
    // (an async lookup, say) — only an explicitly empty offer counts.
    if (!options) return false;
    return options.every((option) => option.isHidden);
  }

  static filterFieldsByConfig(
    fields: Array<{ key: string; type: string }>,
    config: FieldVisibilityConfig,
  ): Array<{ key: string; type: string }> {
    return fields.filter((field) => {
      if (FieldTypeAssertion.INTERACTION_REQUIRED_FIELDS.has(field.key)) return false;
      if (FieldTypeAssertion.isEmptyDropdown(field)) {
        logger.debug(
          `Field "${field.key}" is a dropdown with no selectable options — the app renders no control, skipping`,
        );
        return false;
      }
      const visibilityFn = FieldTypeAssertion.FIELD_CONFIG_MAP[field.key];
      return visibilityFn ? visibilityFn(config) : true;
    });
  }

  static findFieldsetByName(
    journalData: JournalData,
    sectionName: string,
  ): { name: string; fields: any[] } | undefined {
    for (const page of journalData.pages) {
      const match = page.fieldsets.find((fs) => fs.name === sectionName);
      if (match) return match;
    }
    return undefined;
  }

  async assertFieldTypesInSection(
    sectionName: string,
    fields: Array<{ type: string }>,
  ): Promise<void> {
    const section = this.getSectionLocator(sectionName);
    const seenTypes = new Set<string>();

    for (const field of fields) {
      const { type } = field;
      if (seenTypes.has(type)) continue;
      if (!(type in FieldTypeAssertion.SELECTORS)) {
        logger.debug(`Field type "${type}" has no selector mapping — skipping`);
        continue;
      }
      seenTypes.add(type);

      const selector = FieldTypeAssertion.SELECTORS[type];

      if (selector === null) {
        logger.debug(`Field type "${type}" has null selector — skipping assertion`);
        continue;
      }

      logger.debug(`Asserting "${type}" element visible in "${sectionName}" using selector: ${selector}`);
      await expect(
        section.locator(selector).first(),
        `Expected "${type}" element (${selector}) to be visible in section "${sectionName}"`,
      ).toBeVisible();
    }
  }
}
