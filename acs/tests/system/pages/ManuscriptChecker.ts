import { Locator, Page } from '@playwright/test';
import { BasePage } from './BasePage';
import { TIMEOUTS } from '../constants/test-timeouts';
import { manuscriptCheckerPath } from '../fixtures/journal-config/manuscript-checker-journals';

/**
 * The Manuscript checker page (`/app/manuscript-checker?journal=acs-<code>`).
 *
 * The page has three parts, in order: a single manuscript upload, up to three
 * journal slots each needing its own manuscript type, and the assessment areas
 * to run. "Check manuscript" replaces the form with an "Assessment results"
 * card holding one score per journal.
 */
export class ManuscriptChecker extends BasePage {
  private static readonly CHECKER_SELECTORS = {
    title: '.manuscript-checker__title',

    // Manuscript upload
    uploadSection: '.manuscript-upload-section',
    fileInput: 'input[type="file"]',
    attachedFileName: '.form-file__name',
    removeFileBtn: 'button.form-file__reset',
    // Shown in place of the hint text when the file is the wrong type. Unlike
    // the submission form's filetype toast this one is permanent, not transient.
    uploadError: '.file-upload-area__error-msg',

    // Journal slots
    slot: '.journal-slot',
    slotName: '.journal-slot__name',
    addJournalBtn: 'button.journal-slots__add',
    replaceJournalBtn: 'button[aria-label="Replace journal"]',
    removeJournalBtn: 'button[aria-label="Remove journal"]',
    // "You must select a manuscript type…" — raised on the journal-slots
    // SECTION, not inside the offending slot, so it can't name the journal.
    slotsError: '.journal-slots__error',

    // "Select journal" picker modal
    modal: '.c-modal',
    pickerRow: '.c-radio__label',
    pickerRowName: '.picker-row__name',
    // The <label> is what registers the click — the radio itself is
    // tabindex="-1" and clicking it leaves the row unselected.
    pickerRowLabel: '.c-radio__text',
    pickerSearch: 'Search title or keyword',

    // Manuscript type dropdown inside a slot
    typeDropdown: '.multiselect-wrapper',
    typeOption: 'li.multiselect-option',
    typeSelected: '.multiselect-single-label',

    // Assessment areas
    areaCheckbox: 'button.c-checkbox__box',

    // Actions and validation
    actions: '.check-setup__actions',
    validationError: '.check-setup__error',

    // Confirmation modals raised by "Continue to submission"
    modalTitle: '.c-modal__title',

    // Results
    results: '.assessment-results',
    resultsActions: '.assessment-results__actions',
    resultJournalRadio: '[role="radio"]',
    // "The Scope check could not be completed" — the external service failed.
    resultError: '.result-error, .results-row',
    resultJournalName: '.assessment-results__journal-name',
    scopeRowCell: '.scope-row .results-grid__cell',
    scoreBadge: '.scope-score-badge',
  } as const;

  static readonly TEXT = {
    checkManuscript: 'Check manuscript',
    continueToSubmission: 'Continue to submission',
    addJournal: 'Add journal',
    selectJournal: 'Select journal',
    continueWithoutChecking: 'Continue without checking',
    cancel: 'Cancel',
  } as const;

  /** Titles of the two confirmation modals "Continue to submission" can raise. */
  static readonly MODALS = {
    // Shown from the setup form, before any check has been run.
    NOT_CHECKED: 'Continue without checking your manuscript?',
    // Shown from the results card while the checks are still settling.
    STILL_RUNNING: 'Continue while the checks run?',
  } as const;

  /** The only assessment area the checker currently offers. */
  static readonly AREAS = {
    SCOPE: 'Scope',
  } as const;

  static readonly ERRORS = {
    MANUSCRIPT_REQUIRED:
      'You must upload a manuscript to check it against a journal.',
    AREA_REQUIRED:
      'You must select at least one assessment area to check your manuscript against.',
    TYPE_REQUIRED:
      'You must select a manuscript type to check your manuscript against this journal.',
    INVALID_FILE_TYPE: 'Upload a DOC, DOCX, TEX or ZIP file.',
    SCOPE_CHECK_FAILED: 'The Scope check could not be completed',
  } as const;

  /** The checker accepts at most three journals; "Add journal" then disappears. */
  static readonly MAX_JOURNALS = 3;

  private static readonly CHECKER_TIMEOUTS = {
    // The slot card is rendered from an API call and takes ~10s on publishprep.
    slotRendered: TIMEOUTS.PAGE_LOAD,
    // Scoring runs against an external service (GlobalCampus).
    results: TIMEOUTS.UPLOAD_COMPLETE,
  } as const;

  constructor(page: Page) {
    super(page);
  }

  // ── Navigation ───────────────────────────────────────────────────────────

  /** Open the checker for one journal, e.g. `ol`, and wait for its slot card. */
  async navigateToJournal(code: string): Promise<void> {
    await this.navigateTo(manuscriptCheckerPath(code));
    await this.journalSlots.first().waitFor({
      state: 'visible',
      timeout: ManuscriptChecker.CHECKER_TIMEOUTS.slotRendered,
    });
  }

  get title(): Locator {
    return this.page.locator(ManuscriptChecker.CHECKER_SELECTORS.title);
  }

  // ── Manuscript ───────────────────────────────────────────────────────────

  /**
   * Attach a manuscript. An accepted file REPLACES the drop area with the
   * attached-file row, taking the file input with it, so a second upload has
   * to detach the first one or it waits on an input that no longer exists.
   * A rejected file (wrong type) leaves the input in place.
   */
  async uploadManuscript(filePath: string): Promise<void> {
    this.logger.action(`Uploading manuscript ${filePath}`);
    if (await this.attachedManuscriptName.count()) {
      await this.removeManuscript();
    }
    await this.page
      .locator(ManuscriptChecker.CHECKER_SELECTORS.uploadSection)
      .locator(ManuscriptChecker.CHECKER_SELECTORS.fileInput)
      .setInputFiles(filePath);
  }

  /** Detach the manuscript, putting the drop area (and its input) back. */
  async removeManuscript(): Promise<void> {
    this.logger.action('Removing the attached manuscript');
    await this.page
      .locator(ManuscriptChecker.CHECKER_SELECTORS.uploadSection)
      .locator(ManuscriptChecker.CHECKER_SELECTORS.removeFileBtn)
      .click();
    await this.attachedManuscriptName.waitFor({ state: 'detached' });
  }

  /** "Upload a DOC, DOCX, TEX or ZIP file." — shown for a rejected filetype. */
  get uploadError(): Locator {
    return this.page.locator(ManuscriptChecker.CHECKER_SELECTORS.uploadError);
  }

  get attachedManuscriptName(): Locator {
    return this.page
      .locator(ManuscriptChecker.CHECKER_SELECTORS.uploadSection)
      .locator(ManuscriptChecker.CHECKER_SELECTORS.attachedFileName);
  }

  // ── Journal slots ────────────────────────────────────────────────────────

  get journalSlots(): Locator {
    return this.page.locator(ManuscriptChecker.CHECKER_SELECTORS.slot);
  }

  /** The journal titles currently held in the slots, in display order. */
  async getSlotJournalTitles(): Promise<string[]> {
    const names = this.page.locator(
      ManuscriptChecker.CHECKER_SELECTORS.slotName,
    );
    return (await names.allTextContents()).map((name) => name.trim());
  }

  get addJournalButton(): Locator {
    return this.page.locator(ManuscriptChecker.CHECKER_SELECTORS.addJournalBtn);
  }

  /** Open "Select journal", pick `journalTitle`, and confirm. */
  async addJournal(journalTitle: string): Promise<void> {
    this.logger.action(`Adding journal "${journalTitle}"`);
    await this.addJournalButton.click();
    await this.pickInPicker(journalTitle);
    // The modal closes before the new slot card is fetched and rendered, so
    // waiting only on the modal leaves the slot missing for a moment.
    await this.getSlot(journalTitle).waitFor({
      state: 'visible',
      timeout: ManuscriptChecker.CHECKER_TIMEOUTS.slotRendered,
    });
  }

  /** Choose a journal in the open picker and confirm it. */
  private async pickInPicker(journalTitle: string): Promise<void> {
    // The picker lists far more journals than it renders in one pass (30 at a
    // time as of 2026-10-20), so a row further down simply is not in the DOM.
    // Narrow the list by search first rather than waiting on a row that will
    // never mount.
    await this.searchJournals(journalTitle);
    await this.getPickerRow(journalTitle)
      .locator(ManuscriptChecker.CHECKER_SELECTORS.pickerRowLabel)
      .click();
    await this.modal
      .getByRole('button', { name: ManuscriptChecker.TEXT.selectJournal })
      .click();
    await this.modal.waitFor({ state: 'hidden' });
  }

  /** Swap the journal in `currentTitle`'s slot for `newTitle`. */
  async replaceJournal(currentTitle: string, newTitle: string): Promise<void> {
    this.logger.action(`Replacing "${currentTitle}" with "${newTitle}"`);
    await this.getSlot(currentTitle)
      .locator(ManuscriptChecker.CHECKER_SELECTORS.replaceJournalBtn)
      .click();
    await this.pickInPicker(newTitle);
    await this.getSlot(newTitle).waitFor({
      state: 'visible',
      timeout: ManuscriptChecker.CHECKER_TIMEOUTS.slotRendered,
    });
  }

  /** Drop a journal's slot. Only offered while more than one slot is filled. */
  async removeJournal(journalTitle: string): Promise<void> {
    this.logger.action(`Removing journal "${journalTitle}"`);
    const slot = this.getSlot(journalTitle);
    await slot
      .locator(ManuscriptChecker.CHECKER_SELECTORS.removeJournalBtn)
      .click();
    await slot.waitFor({ state: 'detached' });
  }

  /** Type into the picker's search box to narrow the journal list. */
  async searchJournals(query: string): Promise<void> {
    await this.modal
      .getByRole('textbox', {
        name: ManuscriptChecker.CHECKER_SELECTORS.pickerSearch,
      })
      .fill(query);
  }

  /** Open the picker without choosing anything — for inspecting what it offers. */
  async openJournalPicker(): Promise<void> {
    await this.addJournalButton.click();
    await this.modal.waitFor({ state: 'visible' });
  }

  private get modal(): Locator {
    return this.page.locator(ManuscriptChecker.CHECKER_SELECTORS.modal);
  }

  /** One row of the "Select journal" picker, matched on the journal title. */
  getPickerRow(journalTitle: string): Locator {
    return this.modal
      .locator(ManuscriptChecker.CHECKER_SELECTORS.pickerRow)
      .filter({
        has: this.page.locator(
          ManuscriptChecker.CHECKER_SELECTORS.pickerRowName,
          {
            hasText: ManuscriptChecker.exactText(journalTitle),
          },
        ),
      });
  }

  /** The journal titles the picker is currently offering. */
  async getPickerJournalTitles(): Promise<string[]> {
    const names = this.modal.locator(
      ManuscriptChecker.CHECKER_SELECTORS.pickerRowName,
    );
    return (await names.allTextContents()).map((name) => name.trim());
  }

  // ── Manuscript type ──────────────────────────────────────────────────────

  /** Pick the manuscript type on the slot holding `journalTitle`. */
  async selectManuscriptType(
    journalTitle: string,
    manuscriptType: string,
  ): Promise<void> {
    this.logger.action(`Selecting "${manuscriptType}" for ${journalTitle}`);
    const slot = this.getSlot(journalTitle);
    await slot
      .locator(ManuscriptChecker.CHECKER_SELECTORS.typeDropdown)
      .click();
    await slot
      .locator(
        `${ManuscriptChecker.CHECKER_SELECTORS.typeOption}[aria-label="${manuscriptType}"]`,
      )
      .click();
  }

  /** The manuscript types the slot for `journalTitle` offers. */
  async getManuscriptTypes(journalTitle: string): Promise<string[]> {
    const options = this.getSlot(journalTitle).locator(
      ManuscriptChecker.CHECKER_SELECTORS.typeOption,
    );
    return (await options.allTextContents()).map((option) => option.trim());
  }

  getSelectedManuscriptType(journalTitle: string): Locator {
    return this.getSlot(journalTitle).locator(
      ManuscriptChecker.CHECKER_SELECTORS.typeSelected,
    );
  }

  private getSlot(journalTitle: string): Locator {
    return this.journalSlots.filter({
      has: this.page.locator(
        `${ManuscriptChecker.CHECKER_SELECTORS.slotName}[title="${journalTitle}"]`,
      ),
    });
  }

  // ── Assessment areas ─────────────────────────────────────────────────────

  getAssessmentArea(area: string): Locator {
    return this.page.locator(
      `${ManuscriptChecker.CHECKER_SELECTORS.areaCheckbox}[aria-label="${area}"]`,
    );
  }

  async selectAssessmentArea(area: string): Promise<void> {
    this.logger.action(`Selecting assessment area "${area}"`);
    await this.getAssessmentArea(area).click();
  }

  // ── Actions and validation ───────────────────────────────────────────────

  private getActionButton(name: string): Locator {
    return this.page
      .locator(ManuscriptChecker.CHECKER_SELECTORS.actions)
      .getByRole('button', { name });
  }

  get checkManuscriptButton(): Locator {
    return this.getActionButton(ManuscriptChecker.TEXT.checkManuscript);
  }

  get validationErrors(): Locator {
    return this.page.locator(
      ManuscriptChecker.CHECKER_SELECTORS.validationError,
    );
  }

  getValidationError(message: string): Locator {
    return this.validationErrors.filter({ hasText: message }).first();
  }

  /** The "you must select a manuscript type" error, raised on the slots section. */
  get manuscriptTypeError(): Locator {
    return this.page
      .locator(ManuscriptChecker.CHECKER_SELECTORS.slotsError)
      .first();
  }

  /** Click "Check manuscript" and wait for the results card. */
  async runCheck(): Promise<void> {
    this.logger.action('Running the manuscript check');
    await this.checkManuscriptButton.click();
    await this.results.waitFor({
      state: 'visible',
      timeout: ManuscriptChecker.CHECKER_TIMEOUTS.results,
    });
  }

  // ── Results ──────────────────────────────────────────────────────────────

  get results(): Locator {
    return this.page.locator(ManuscriptChecker.CHECKER_SELECTORS.results);
  }

  get resultScores(): Locator {
    return this.page.locator(ManuscriptChecker.CHECKER_SELECTORS.scoreBadge);
  }

  /** The journal columns of the results table, in display order. */
  async getResultJournalTitles(): Promise<string[]> {
    const names = this.page.locator(
      ManuscriptChecker.CHECKER_SELECTORS.resultJournalName,
    );
    return (await names.allTextContents()).map((name) => name.trim());
  }

  /**
   * The Scope score for one journal column.
   *
   * The results table is a grid, not a real table: the journal headings and
   * the Scope row are separate lists that line up by position, so the column
   * is found by the journal's index in the heading row.
   */
  async getScopeScore(journalTitle: string): Promise<number> {
    const titles = await this.getResultJournalTitles();
    const column = titles.indexOf(journalTitle);
    if (column === -1) {
      throw new Error(
        `"${journalTitle}" is not a results column — got ${titles.join(', ')}`,
      );
    }
    const score = await this.page
      .locator(ManuscriptChecker.CHECKER_SELECTORS.scopeRowCell)
      .nth(column)
      .innerText();
    return Number(score.trim());
  }

  // ── Continue to submission ───────────────────────────────────────────────

  /** "Continue to submission" on the setup form, beside "Check manuscript". */
  get continueToSubmissionButton(): Locator {
    return this.getActionButton(ManuscriptChecker.TEXT.continueToSubmission);
  }

  /** "Continue to submission" on the results card, after a check has run. */
  get resultsContinueButton(): Locator {
    return this.page
      .locator(ManuscriptChecker.CHECKER_SELECTORS.resultsActions)
      .getByRole('button', {
        name: ManuscriptChecker.TEXT.continueToSubmission,
      });
  }

  /** The title of whichever confirmation modal is open. */
  get modalTitle(): Locator {
    return this.page.locator(ManuscriptChecker.CHECKER_SELECTORS.modalTitle);
  }

  getModalButton(name: string): Locator {
    return this.modal.getByRole('button', { name });
  }

  /**
   * Leave for the submission form WITHOUT running a check.
   *
   * The page always asks first, and with several journals the prompt says the
   * submission will start against the FIRST one — there is no journal choice
   * on this path.
   */
  async continueWithoutChecking(): Promise<void> {
    this.logger.action('Continuing to submission without checking');
    await this.continueToSubmissionButton.click();
    await this.getModalButton(
      ManuscriptChecker.TEXT.continueWithoutChecking,
    ).click();
  }

  /**
   * Leave for the submission form from the results card.
   *
   * Clicked while the checks are still settling, the page asks to confirm; once
   * they have finished it navigates straight away. Both are normal, so the
   * modal is confirmed only when it is actually there.
   */
  async continueFromResults(): Promise<void> {
    this.logger.action('Continuing to submission from the results');
    await this.resultsContinueButton.click();
    const confirm = this.getModalButton(
      ManuscriptChecker.TEXT.continueToSubmission,
    );
    if (await confirm.count()) {
      await confirm.click();
    }
  }

  /** Choose which journal the submission will use, on the results card. */
  async selectResultJournal(journalTitle: string): Promise<void> {
    this.logger.action(`Selecting "${journalTitle}" for the submission`);
    // Unlike the picker modal, these radios carry no label element — the
    // button itself is the target.
    await this.getResultJournalRadio(journalTitle).click();
  }

  getResultJournalRadio(journalTitle: string): Locator {
    return this.results.locator(
      `${ManuscriptChecker.CHECKER_SELECTORS.resultJournalRadio}[aria-label="${journalTitle}"]`,
    );
  }

  /**
   * Wait for the submission form and hand back its URL.
   *
   * Some journals hop through ScholarOne SSO on the way
   * (`manuscriptcentral.com/common/user_redirect.html?RETURN_URL=…`). That
   * interim URL CONTAINS the submission path inside its RETURN_URL, so match
   * on the host and path rather than on the URL as a string.
   */
  async waitForSubmissionPage(): Promise<URL> {
    await this.page.waitForURL(
      (url) =>
        url.hostname.endsWith('acs.org') && url.pathname === '/app/submission',
      { timeout: ManuscriptChecker.CHECKER_TIMEOUTS.results },
    );
    return new URL(this.page.url());
  }

  /** Anchored matcher, so "Organic Letters" can't match another journal's row. */
  private static exactText(value: string): RegExp {
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`^\\s*${escaped}\\s*$`);
  }
}

export default ManuscriptChecker;
