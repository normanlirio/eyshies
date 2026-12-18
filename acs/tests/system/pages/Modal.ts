import { Page, Locator } from '@playwright/test';
import { logger } from '../utils/logger.instance';
import { ModalActions } from '../fixtures/types/enums';
import { TIMEOUTS } from '../constants/test-timeouts';

export default class Modal {
  private static readonly SELECTORS = {
    modalContent: '.modal__content',
    div: 'div',
    // The upload-choice modal's options are Reka UI radios (2026-12-04): a
    // `.c-radio` row wrapping a `button[role="radio"]` and its `<label>`.
    // Clicking the row does nothing — the click must land on the label.
    radio: '.c-radio',
    radioLabel: '.c-radio__text',
    returnHomeBtn: '.user-feedback__action a',
    delManuscriptConfirmation: '.confirm-modal__actions',
    // Author details modal, opened from a dashboard card's avatar.
    authorDetails: '.modal__content .details',
    authorName: '.name',
    email: '.email',
    authorAffiliation: '.aff',
    authorRoles: '.roles',
    // View Decision modal, opened from a "Decision Made" card.
    decisionHeader: '.modal__content .header',
    decisionTitle: '.title',
    decisionBody: '.modal__content .body',
    mailtoLink: 'a[href^="mailto:"]',
  } as const;

  private static readonly TEXT = {
    recipient: /^\s*To:/,
    uploadChoiceHeading: 'How would you like to fill in the form?',
  } as const;

  private static readonly ROLES = {
    button: 'button' as const,
  } as const;

  private static readonly BUTTON_NAMES = {
    confirm: 'Confirm',
    cancel: 'Cancel',
    continue: 'Continue',
    justUpload: 'Upload file only',
    repopulate: 'Override manuscript data with file',
  } as const;

  // Page instance
  private readonly page: Page;
  private readonly logger = logger;

  // Locator instances - General
  private readonly _returnHomeBtn: Locator;

  // Locator instances - Delete Manuscript
  private readonly delManuscriptConfirmation: Locator;

  constructor(page: Page) {
    this.page = page;

    // General
    this._returnHomeBtn = page.locator(Modal.SELECTORS.returnHomeBtn);

    // Delete Manuscript
    this.delManuscriptConfirmation = page.locator(
      Modal.SELECTORS.delManuscriptConfirmation,
    );

  }

  // Getters
  get returnHomeBtn() {
    return this._returnHomeBtn;
  }

  /**
   * Author details modal — opened by clicking an author's avatar on a dashboard
   * card. Scoped to `.modal__content .details`, NOT the `role="dialog"`
   * wrapper: that wrapper is zero-height, so `toBeVisible()` fails against it
   * even while the modal is plainly on screen.
   */
  get authorModal() {
    return this.page.locator(Modal.SELECTORS.authorDetails);
  }

  get authorName() {
    return this.authorModal.locator(Modal.SELECTORS.authorName);
  }

  get email() {
    return this.authorModal.locator(Modal.SELECTORS.email);
  }

  /**
   * The author's PRIMARY affiliation: organization, then city and country, one
   * `<span>` each. Only the primary one is shown here.
   */
  get affiliation() {
    return this.authorModal.locator(Modal.SELECTORS.authorAffiliation);
  }

  /** e.g. "Corresponding Author (CA)", "Author (AU)" — one `<span>` each. */
  get authorRoles() {
    return this.authorModal.locator(Modal.SELECTORS.authorRoles);
  }

  /** View Decision modal — the decision letter for a decisioned manuscript. */
  get decisionHeader() {
    return this.page.locator(Modal.SELECTORS.decisionHeader);
  }

  /** e.g. "Final decision on ES&T manuscript es-2026-15796a". */
  get decisionTitle() {
    return this.decisionHeader.locator(Modal.SELECTORS.decisionTitle);
  }

  /** The letter body, carrying the Manuscript ID and Title lines. */
  get decisionBody() {
    return this.page.locator(Modal.SELECTORS.decisionBody);
  }

  /**
   * The "To:" address on the decision letter — a mailto link, not plain text.
   * Matched on the line's own label rather than its position among From / To /
   * CC, which would break the moment the letter grows another address.
   */
  get recipient() {
    return this.decisionHeader
      .locator(Modal.SELECTORS.div)
      .filter({ hasText: Modal.TEXT.recipient })
      .locator(Modal.SELECTORS.mailtoLink);
  }

  get modalContent() {
    return this.page.locator(Modal.SELECTORS.modalContent);
  }

  // Actions
  async clickReturnHomeBtn() {
    await this.returnHomeBtn.click();
  }

  async clickActionButton(actions: ModalActions) {
    this.logger.action(`Clicking ${actions} button`);

    await this.page.getByRole(Modal.ROLES.button, { name: actions }).click();
  }

  async clickJustUploadBtn() {
    this.logger.action(`Clicking ${ModalActions.JUST_UPLOAD} button`);
    await this.uploadChoiceOption(ModalActions.JUST_UPLOAD).click();
  }

  /**
   * One option row of the upload-choice modal, resolved down to the `<label>`
   * that actually registers the click.
   */
  private uploadChoiceOption(optionLabel: string): Locator {
    return this.modalContent
      .locator(Modal.SELECTORS.radio)
      .filter({ hasText: optionLabel })
      .first()
      .locator(Modal.SELECTORS.radioLabel);
  }

  /**
   * The other branch of the upload-choice modal: discard whatever is already on
   * the form and refill it from the newly uploaded file. Pair with
   * `clickActionButton(ModalActions.CONTINUE)` to commit the choice.
   */
  async clickOverrideWithFileBtn() {
    this.logger.action(`Clicking ${ModalActions.OVERRIDE_WITH_FILE} button`);
    await this.uploadChoiceOption(ModalActions.OVERRIDE_WITH_FILE).click();
  }

  /**
   * The upload-choice modal, by its heading. Only shown when a manuscript is
   * uploaded over a form that ALREADY holds data — a first upload onto an empty
   * draft extracts straight away with no prompt.
   *
   * Scoped to `.modal__content`, NOT to the `role="dialog"` wrapper: that
   * wrapper is a zero-height container whose panel renders elsewhere, so
   * `toBeVisible()` against it fails even while the modal is on screen.
   */
  get uploadChoiceModal(): Locator {
    return this.modalContent.filter({
      hasText: Modal.TEXT.uploadChoiceHeading,
    });
  }

  // Some environments no longer show the "Upload file only" vs "Override
  // manuscript data with file" choice after a manuscript upload — the app
  // auto-extracts and pre-populates the form instead, with no modal at all.
  // Wait briefly for the choice modal; if it doesn't show up, there's nothing
  // to click and the caller should just continue. Returns whether the modal
  // appeared, so the caller knows whether a follow-up "Continue" click is needed.
  async clickJustUploadBtnIfPresent(): Promise<boolean> {
    const justUploadRadio = this.uploadChoiceOption(ModalActions.JUST_UPLOAD);

    const appeared = await justUploadRadio
      .waitFor({ state: 'visible', timeout: TIMEOUTS.ELEMENT_VISIBLE })
      .then(() => true)
      .catch(() => false);

    if (!appeared) {
      this.logger.action('Upload-choice modal did not appear — continuing without it.');
      return false;
    }

    this.logger.action(`Clicking ${ModalActions.JUST_UPLOAD} button`);
    await justUploadRadio.click();
    return true;
  }
}
