import { Page, Locator, expect } from '@playwright/test';
import { logger } from '../utils/logger.instance';
import { TypeaheadSelectable } from './interfaces/TypeaheadSelectable';
import { FormFieldInteraction } from './interfaces/FormFieldInteraction';
import { TIMEOUTS } from '../constants/test-timeouts';

/**
 * The affiliation modal's field labels, exactly as rendered. Country is a
 * multiselect with no input element, so it is read differently from the rest —
 * see {@link Affiliations.readAffiliationFields}.
 */
export const AFFILIATION_FIELDS = {
  organization: 'Organization',
  country: 'Country',
  state: 'State / Province / Region',
  zipCode: 'Zip / Postal Code',
  city: 'City',
} as const;

/**
 * What the organization directory auto-filled for one affiliation, read back
 * out of the modal before it is saved. These are the values the generated JATS
 * XML must carry — see `parseAffiliations` in `@utils/jats`.
 */
export interface CapturedAffiliation {
  organization: string;
  country: string;
  state: string;
  /** '' when the directory has no postal code for this organization. */
  zipCode: string;
  city: string;
}

/**
 * How many times to re-pick an organization from the typeahead before giving
 * up. One re-pick covers the re-render race; the third is slack for a slow
 * directory lookup.
 */
const SELECT_ORGANIZATION_ATTEMPTS = 3;

export default class Affiliations
  implements TypeaheadSelectable, FormFieldInteraction
{
  private static readonly SELECTORS = {
    affiliationsModalBody: '.modal__body',
    formField: '.form__field',
    autocompleteItem: '.typeahead__item',
    formActions: '.form__actions',
    verifyIcon: '[title="Verified"][aria-label="Verified"]',
    typeaheadResult: '.typeahead__result',
    countryDropdown: '.multiselect.dropdown-component[input-id="0-country"]',
    affiliationItem: '.affiliation',
    validationError: 'ul.validation--error li.validation__entry',
    dragHandle: '.drag-trigger',
    // The "Primary" badge on a saved affiliation card. The design-system
    // class moved from `.tag--primary` to `.c-badge--primary` in the 2026-12
    // UI refresh, so key on the app's OWN `affiliation__details__tag` — it
    // survives the badge component being restyled again.
    primaryTag: '.affiliation__details__tag',
    feedbackToast: '.user-feedback',
    multiselectValue: '.multiselect-wrapper',
    // The modal's own box. The `role="dialog"` wrapper around it is
    // zero-height, so `toBeVisible()` fails on it while the modal is plainly on
    // screen — scope to the content instead (2026-09-24 gotcha).
    modalContent: '.modal__content',
  } as const;

  /**
   * The blocking modal the app raises on the dashboard when the signed-in user
   * has no affiliation yet.
   *
   * ACS's SSO signup form carries no Organization block, so every freshly
   * registered account arrives without one — and an account with no affiliation
   * cannot submit ("Submitting user is missing an affiliation."). The app asks
   * for it on login and offers only Log Out until it is given.
   */
  static readonly PRIMARY_PROMPT = {
    title: 'Add Your Primary Affiliation',
    submitButton: 'Update Profile',
  } as const;

  protected static readonly HTML_TAGS = {
    input: 'input',
  };

  constructor(private page: Page) {}

  get modalBody(): Locator {
    return this.page.locator(Affiliations.SELECTORS.affiliationsModalBody);
  }

  get formField(): Locator {
    return this.page.locator(Affiliations.SELECTORS.formField);
  }

  get autocompletItem(): Locator {
    return this.page.locator(Affiliations.SELECTORS.autocompleteItem);
  }

  get formActions(): Locator {
    return this.page.locator(Affiliations.SELECTORS.formActions);
  }

  getAffiliationFormField(field: string) {
    return this.modalBody
      .locator(Affiliations.SELECTORS.formField)
      .filter({ hasText: field })
      .locator(Affiliations.HTML_TAGS.input)
      .first();
  }

  async fillUpField(field: string, input: string, typeAhead: boolean = false) {
    await this.fillFormField(field, input, { typeAhead });
  }

  async fillFormField(
    field: string,
    value: string,
    options?: { typeAhead?: boolean },
  ): Promise<void> {
    logger.action(`Typing ${value} to ${field} field`);
    const locator = this.getFormFieldLocator(field);
    if (options?.typeAhead) {
      await locator.click();
      await locator.pressSequentially(value, { delay: 150 });
      // The typeahead re-renders on each debounced search response, which can
      // reset the input mid-typing and drop leading characters. If that happened,
      // set the full value atomically so the search runs on the complete term.
      if ((await locator.inputValue()) !== value) {
        await locator.fill(value);
      }
      return;
    }
    await locator.fill(value);
  }

  getFormFieldLocator(field: string, _options?: any): Locator {
    return this.getAffiliationFormField(field);
  }

  async selectAnOrganization(organization: string) {
    await this.selectFromTypeahead(organization);
  }

  /**
   * Keeps a typed organization the system does not recognize by clicking the
   * "Use this organization: <org>" option in the typeahead (i.e. ignore the
   * no-match suggestion and use the entry as typed). The modal then shows the
   * "We could not identify your organization…" notice.
   */
  async useUnrecognizedOrganization(organization: string): Promise<void> {
    logger.action(`Using unrecognized organization: ${organization}`);
    await this.modalBody
      .getByText(`Use this organization: ${organization}`)
      .click();
  }

  async selectFromTypeahead(itemText: string): Promise<void> {
    await this.autocompletItem
      .filter({ hasText: itemText })
      .waitFor({ state: 'visible', timeout: 30000 });
    await this.autocompletItem.filter({ hasText: itemText }).click();
  }

  async clickAffiliationFormActionBtn(action: string = 'Add'): Promise<void> {
    logger.action('clicking affiliation form action button');

    const button = this.modalBody.getByRole('button', {
      name: action,
      exact: true,
    });
    await this.page.waitForSelector(Affiliations.SELECTORS.verifyIcon);
    await button.click({ force: true, timeout: 10000 });
  }

  /**
   * Types an organization name into the affiliation typeahead and selects it.
   *
   * City, Country, and the other location fields auto-populate from the
   * selection. Department and Address are optional, so we leave them blank.
   * @param organization - organization name to search for and select
   */
  async fillAffiliationWithOrganization(organization: string) {
    logger.action(`Filling affiliation with organization: ${organization}`);

    // Type the organization, then pick it from the typeahead. The typeahead can
    // auto-select an exact match and close its dropdown, leaving the suggestion
    // hidden — so click it only if it is actually shown; otherwise it is already
    // selected and we can proceed to submit.
    await this.fillUpField('Organization', organization, true);
    const suggestion = this.autocompletItem
      .filter({ hasText: organization })
      .first();

    try {
      await suggestion.waitFor({
        state: 'visible',
        timeout: TIMEOUTS.SECTION_VISIBILITY,
      });
    } catch {
      logger.action(
        `Organization "${organization}" already selected; skipping suggestion click`,
      );
      return;
    }

    // The typeahead re-renders on every debounced search response, so a click
    // can land on a row the app is about to replace: the dropdown stays open,
    // nothing is filled in, and the run dies 150s later in whatever waits for
    // the "Verified" badge. Prove the pick registered, and re-pick if it did
    // not. Every caller passes a directory-known organization, so the badge is
    // the right proof — an unrecognised one never offers a suggestion to click
    // and returns above.
    for (let attempt = 1; attempt <= SELECT_ORGANIZATION_ATTEMPTS; attempt++) {
      try {
        await suggestion.click({ timeout: TIMEOUTS.SECTION_VISIBILITY });
        await this.modalBody
          .locator(Affiliations.SELECTORS.verifyIcon)
          .waitFor({
            state: 'visible',
            timeout: TIMEOUTS.SECTION_VISIBILITY,
          });
        return;
      } catch {
        logger.action(
          `Organization "${organization}" did not register as selected ` +
            `(attempt ${attempt}/${SELECT_ORGANIZATION_ATTEMPTS})`,
        );
      }
    }

    throw new Error(
      `Organization "${organization}" never registered as selected: the ` +
        `typeahead suggestion was clicked ${SELECT_ORGANIZATION_ATTEMPTS} ` +
        `times and the affiliation modal still shows no "Verified" badge, so ` +
        `the organization directory never filled in Country/City. Check that ` +
        `the organization is still in the directory before treating this as a ` +
        `timing problem.`,
    );
  }

  /**
   * Gets the text content of affiliation items
   * @returns Array of affiliation text contents
   */
  async getAffiliationItemTexts(): Promise<string[]> {
    const items = await this.page
      .locator(Affiliations.SELECTORS.affiliationItem)
      .allTextContents();
    return items;
  }

  async clickActionButton(action: string): Promise<void> {
    logger.action(`Clicking ${action} button`);
    const addButton = this.modalBody.getByRole('button', {
      name: action,
    });
    await addButton.click();
  }

  /**
   * Submits the affiliation form without waiting for the organization "Verified"
   * icon. Use this to submit an empty (or invalid) form and surface the
   * required-field validation errors — the icon never appears in that case, so
   * clickAffiliationFormActionBtn() would hang.
   */
  async submitAffiliationForm(action: string = 'Add'): Promise<void> {
    logger.action(`Submitting affiliation form via ${action} button`);
    await this.modalBody
      .getByRole('button', { name: action, exact: true })
      .click({ force: true });
  }

  /** Waits for the organization "Verified" badge to appear inside the modal. */
  async waitForOrganizationVerified(): Promise<void> {
    await this.modalBody
      .locator(Affiliations.SELECTORS.verifyIcon)
      .waitFor({ state: 'visible' });
  }

  /** All validation errors currently shown in the affiliation modal. */
  get validationErrors(): Locator {
    return this.modalBody.locator(Affiliations.SELECTORS.validationError);
  }

  /** A single required-field validation error in the affiliation modal, by copy. */
  getValidationError(message: string): Locator {
    return this.validationErrors.filter({ hasText: message });
  }

  /** The validation error scoped to one field's form group (e.g. "Department"). */
  getFieldValidationError(fieldLabel: string): Locator {
    return this.modalBody
      .locator(Affiliations.SELECTORS.formField)
      .filter({ hasText: fieldLabel })
      .locator(Affiliations.SELECTORS.validationError);
  }

  /** All saved affiliation cards on the author, in list order (primary first). */
  get savedAffiliations(): Locator {
    return this.page.locator(Affiliations.SELECTORS.affiliationItem);
  }

  /**
   * Dismisses the draft-save feedback toast via its close ("X") button if it is
   * overlaying the page, so it can't intercept the next click. Targets the
   * "close feedback component" button specifically (the toast's only button) —
   * it just closes, it does not navigate.
   */
  async dismissFeedbackToastIfPresent(): Promise<void> {
    const toast = this.page.locator(Affiliations.SELECTORS.feedbackToast).first();
    if (!(await toast.isVisible().catch(() => false))) return;
    logger.action('Dismissing the draft-save feedback toast');
    await toast
      .getByRole('button', { name: 'close feedback component' })
      .click()
      .catch(() => {});
    await toast.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
  }

  /** A saved affiliation card on the author, located by its organization name. */
  getSavedAffiliation(organization: string): Locator {
    return this.savedAffiliations.filter({ hasText: organization });
  }

  /**
   * The "Primary" tag shown only on the author's current primary affiliation.
   *
   * Filtered on its label so a future tag of some other kind in the same slot
   * cannot pass this off as "primary".
   */
  getPrimaryBadge(organization: string): Locator {
    return this.getSavedAffiliation(organization)
      .locator(Affiliations.SELECTORS.primaryTag)
      .filter({ hasText: 'Primary' });
  }

  /** Deletes a saved affiliation card by its organization name. */
  async deleteAffiliation(organization: string): Promise<void> {
    logger.action(`Deleting affiliation: ${organization}`);
    // Clear the draft-save toast so it can't overlay the card, then hover to
    // reveal the delete icon before clicking it.
    await this.dismissFeedbackToastIfPresent();
    const card = this.getSavedAffiliation(organization);
    await card.hover();
    await card.getByRole('button', { name: /delete|remove/i }).click();
  }

  /** Clicks "Set as primary" on a non-primary saved affiliation card. */
  async setPrimaryViaLink(organization: string): Promise<void> {
    logger.action(`Setting "${organization}" as primary via the Set Primary link`);
    // Clear any lingering draft-save toast that could overlay the link.
    await this.dismissFeedbackToastIfPresent();
    await this.getSavedAffiliation(organization)
      .getByText(/set (as )?primary/i)
      .click();
  }

  /**
   * Drags an affiliation's handle (the double-ellipsis) above another affiliation
   * to re-order the list. The card at the top of the list is the primary one.
   */
  async dragAffiliationToTop(
    organization: string,
    targetOrganization: string,
  ): Promise<void> {
    logger.action(`Dragging affiliation "${organization}" above "${targetOrganization}"`);
    // Clear any lingering draft-save toast that could overlay the cards.
    await this.dismissFeedbackToastIfPresent();
    const handle = this.getSavedAffiliation(organization).locator(
      Affiliations.SELECTORS.dragHandle,
    );
    await handle.dragTo(this.getSavedAffiliation(targetOrganization), { targetPosition: { x: 10, y: 5 } });
  }

  /**
   * Reads back what the directory auto-filled for the currently selected
   * organization, without saving.
   *
   * Call it only after the organization has been picked from the typeahead:
   * City is required and always populated by a resolved organization, so this
   * waits for City to carry a value first. That wait is load-bearing — the
   * values below are read with `inputValue()`/`innerText()`, which opt out of
   * Playwright's auto-waiting and would otherwise happily return the empty
   * pre-lookup state.
   */
  async readAffiliationFields(): Promise<CapturedAffiliation> {
    await expect(
      this.getFormFieldLocator(AFFILIATION_FIELDS.city),
    ).not.toHaveValue('');

    return {
      organization: await this.readFieldValue(AFFILIATION_FIELDS.organization),
      country: await this.readFieldValue(AFFILIATION_FIELDS.country),
      state: await this.readFieldValue(AFFILIATION_FIELDS.state),
      zipCode: await this.readFieldValue(AFFILIATION_FIELDS.zipCode),
      city: await this.readFieldValue(AFFILIATION_FIELDS.city),
    };
  }

  /**
   * Reads one affiliation field, whichever of the two shapes it has.
   *
   * The modal mixes text inputs and multiselects, and WHICH one a field is can
   * depend on the organization: Country is always a multiselect, and
   * State / Province / Region is a multiselect for a country the directory has a
   * subdivision list for (Australia → "New South Wales") but a plain text input
   * for one it doesn't (Switzerland → "Bern"). A multiselect has no input
   * element at all, so reading it with `inputValue()` doesn't return the wrong
   * value — it waits 150s for an input that will never exist, which reads like a
   * broken selector rather than a field that is simply a different control.
   *
   * Checking for the multiselect FIRST is deliberate: a text field never has a
   * multiselect wrapper, so that test can't misfire.
   */
  private async readFieldValue(label: string): Promise<string> {
    const group = this.getFieldGroup(label);
    const multiselect = group.locator(
      Affiliations.SELECTORS.multiselectValue,
    );

    if ((await multiselect.count()) > 0) {
      return (await multiselect.first().innerText()).trim();
    }
    return (
      await group.locator(Affiliations.HTML_TAGS.input).first().inputValue()
    ).trim();
  }

  /**
   * Adds one affiliation and returns what the directory filled in for it.
   *
   * The modal must already be open (`clickAddAffiliationBtn()`). The values are
   * read BEFORE the form is submitted, because that is the only place the
   * directory's own country/city/state/zip are visible as fields.
   *
   * @param organization - organization name to search for and select
   */
  async addAffiliationAndCapture(
    organization: string,
  ): Promise<CapturedAffiliation> {
    await this.fillAffiliationWithOrganization(organization);
    await this.waitForOrganizationVerified();

    const captured = await this.readAffiliationFields();
    logger.info(`Captured affiliation: ${JSON.stringify(captured)}`);

    await this.clickAffiliationFormActionBtn();
    await this.modalBody.waitFor({ state: 'hidden', timeout: 15000 });

    return captured;
  }

  /** The "Add Your Primary Affiliation" modal, by its own title. */
  get primaryAffiliationPrompt(): Locator {
    return this.page
      .locator(Affiliations.SELECTORS.modalContent)
      .filter({ hasText: Affiliations.PRIMARY_PROMPT.title });
  }

  /**
   * Answers the "Add Your Primary Affiliation" modal with one organization.
   *
   * The app raises it a few seconds AFTER the dashboard loads, so this waits for
   * the modal rather than assuming it is already there. The form inside is the
   * same affiliation form used everywhere else; only the submit button differs
   * ("Update Profile", not "Add").
   *
   * @param organization - organization name to search for and select
   */
  async addPrimaryAffiliationFromPrompt(organization: string): Promise<void> {
    logger.action(`Adding primary affiliation: ${organization}`);
    await this.primaryAffiliationPrompt.waitFor({
      state: 'visible',
      timeout: 60000,
    });

    await this.fillAffiliationWithOrganization(organization);
    await this.waitForOrganizationVerified();

    await this.modalBody
      .getByRole('button', {
        name: Affiliations.PRIMARY_PROMPT.submitButton,
        exact: true,
      })
      .click();
    await this.primaryAffiliationPrompt.waitFor({
      state: 'hidden',
      timeout: 30000,
    });
  }

  /** One field's form group in the modal, located by its label text. */
  private getFieldGroup(label: string): Locator {
    return this.modalBody
      .locator(Affiliations.SELECTORS.formField)
      .filter({ hasText: label })
      .first();
  }
}
