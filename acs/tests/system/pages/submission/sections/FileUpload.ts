import { Page, Locator, expect } from '@playwright/test';
import { BaseSection } from './BaseSection';
import path from 'path';
import { TIMEOUTS } from '../../../constants/test-timeouts';

export class FileUpload extends BaseSection {
  private static readonly FILE_UPLOAD_SELECTORS = {
    uploadButtons: '.form-file',
    fileInput: 'input[type="file"]',
    uploadedFile: '.uploaded-file',
    deleteFileBtn: '.delete-file-btn',
    loaderAnimation: '.loader-animation',
    fileUploadSuccess: '.user-feedback',
    progressBar: '.progress-bar',
    feedbackCloseBtn: '.user-feedback button',
    // One upload field (Manuscript File / Cover Letter / Other Files).
    uploadField: '.field-block--fileuploadfield',
    // Shown inside a file's row when the platform rejects the upload itself.
    uploadFailed: 'Upload failed',
    // Name of the single file attached to a Manuscript File / Cover Letter field.
    attachedFileName: '.form-file__name',
    // Trash button that detaches that single file.
    removeFileBtn: 'button.form-file__reset',
    // One row of the Other Files list.
    otherFileRow: 'li.form-item',
    otherFileTitle: '.form-item__file',
    designationDropdown: '.multiselect-wrapper',
    designationOption: '.multiselect-option',
    // Only rendered once a designation has been picked; the placeholder
    // ("Select category") is a different node, so this is a clean "is it set?".
    designationLabel: '.multiselect-single-label',
    dragHandle: '.drag-trigger',
    otherFileName: '.form-item__title',
    // Field-level blocking validation ("Manuscript file is required"). Every
    // message is pre-rendered hidden, so always assert on visibility.
    fieldValidationError: 'ul.validation--field li.validation__entry',
    // Transient danger toast rendered inside the field for a rejected filetype.
    filetypeError: '.user-feedback--danger',
  } as const;

  private static readonly TEXT = {
    fileUploadHeader: 'File upload',
    uploadBtn: 'Upload',
  } as const;

  /** Intermediate mouse moves used when dragging a row; a single jump doesn't register. */
  private static readonly DRAG_STEPS = 12;

  /** Pause between drag moves, in ms — without it the list ignores the drag. */
  private static readonly DRAG_STEP_PAUSE = 80;

  static readonly FIELD_LABELS = {
    MANUSCRIPT_FILE: 'Manuscript File',
    COVER_LETTER: 'Cover Letter',
    OTHER_FILES: 'Other Files',
  } as const;

  static readonly ERRORS = {
    MANUSCRIPT_REQUIRED: 'Manuscript file is required',
    COVER_LETTER_REQUIRED: 'Cover letter is required',
    DESIGNATION_REQUIRED: 'Each file must have a valid designation.',
    // Raised when an Other file reuses a name already on the submission (e.g.
    // the Cover Letter's). Unlike the messages above this one shows straight
    // away, without waiting for Review Submission.
    DUPLICATE_FILE: 'Please rename or delete duplicate files and try again.',
  } as const;

  constructor(page: Page) {
    super(page);
    // Clean constructor - no logic!
  }

  get uploadSuccessPopup() {
    return this.page.locator(
      FileUpload.FILE_UPLOAD_SELECTORS.fileUploadSuccess,
    );
  }

  get loaderAnimation() {
    return this.page.locator(FileUpload.FILE_UPLOAD_SELECTORS.loaderAnimation);
  }

  get progressBar() {
    return this.page.locator(FileUpload.FILE_UPLOAD_SELECTORS.progressBar);
  }
  private get uploadButtons(): Locator {
    return this.page.locator(FileUpload.FILE_UPLOAD_SELECTORS.uploadButtons);
  }

  getUploadButtonByText(button: string): Locator {
    return this.uploadButtons.filter({ hasText: button }).last();
  }

  getUploadButtonText(button: string): Promise<string> {
    return this.getUploadButtonByText(button).innerText();
  }

  async uploadFile(file: string, button: string) {
    const fileChooserPromise = this.page.waitForEvent('filechooser');
    await this.clickUploadButton(button);
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles(this.filePath(file));
  }

  private async dismissFeedbackPopupIfPresent(): Promise<void> {
    const popup = this.uploadSuccessPopup;
    if (!await popup.isVisible()) return;
    const closeBtn = this.page.locator(FileUpload.FILE_UPLOAD_SELECTORS.feedbackCloseBtn).first();
    if (await closeBtn.isVisible()) {
      await closeBtn.click();
    } else {
      await this.page.keyboard.press('Escape');
    }
    await popup.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
  }

  private async clickUploadButton(button: string) {
    this.logger.action(`Clicking an upload button named ${button}`);
    await this.dismissFeedbackPopupIfPresent();
    await this.getUploadButtonByText(button).click();
  }

  async uploadManuscript(fileName: string, buttonText: string) {
    this.logger.action(`Uploading manuscript file: ${fileName}`);
    await this.uploadFile(fileName, buttonText);
    await this.waitForUploadToComplete();
  }

  /**
   * Whether this form renders an upload field with the given button text.
   *
   * Used to tell a fresh submission (Cover Letter) from a revision or
   * resubmission (Response to Reviewers), which render different fields in the
   * same slot. Short timeout on purpose: the caller has a fallback, so waiting
   * the full 150s for a field that is deliberately absent is pure cost.
   */
  async hasUploadField(buttonText: string, timeout = 10000): Promise<boolean> {
    return this.getUploadButtonByText(buttonText)
      .first()
      .isVisible({ timeout })
      .catch(() => false);
  }

  async uploadCoverLetter(fileName: string, buttonText: string) {
    this.logger.action(`Uploading cover letter: ${fileName}`);
    await this.uploadFile(fileName, buttonText);
    await this.waitForUploadToComplete();
  }

  async waitForUploadToComplete() {
    // waitFor({state: 'hidden'}) resolves immediately if the loader never
    // attached yet, so confirm it actually showed up before waiting for it
    // to go away - otherwise a slow-to-render loader lets this return before
    // the upload (e.g. cover letter) has actually finished.
    await this.loaderAnimation
      .waitFor({ state: 'visible', timeout: TIMEOUTS.ELEMENT_VISIBLE })
      .catch(() => {});
    await this.waitForVisibility(this.loaderAnimation, false);
  }

  async verifyUploadSuccess() {
    await this.page.waitForTimeout(500);
    return {
      loaderHidden: await this.loaderAnimation.isHidden(),
      popupHidden: await this.uploadSuccessPopup.isHidden(),
    };
  }

  // Per-field helpers. One `.field-block--fileuploadfield` per upload field, so
  // every locator below is scoped by the field's label (see FIELD_LABELS).

  /** The whole upload field (label + control + its own validation messages). */
  /**
   * Fails loudly if the platform rejected either required upload.
   *
   * `waitForUploadComplete()` cannot catch this: it waits for the "Please wait
   * for upload to complete." notice to DETACH, and a failed upload detaches it
   * exactly like a successful one. The submission then limps on and dies much
   * later — Review Submission silently refuses to advance, so the run reports a
   * missing author on the review screen, 150s and three steps from the real
   * cause (seen 2026-10-21). Call this straight after the upload wait so the
   * failure names itself.
   */
  async assertUploadsSucceeded(
    fieldLabels: string[] = ['Manuscript File', 'Cover Letter'],
  ): Promise<void> {
    for (const label of fieldLabels) {
      const failed = this.getUploadField(label).getByText(
        FileUpload.FILE_UPLOAD_SELECTORS.uploadFailed,
      );
      if (await failed.isVisible().catch(() => false)) {
        throw new Error(
          `The platform rejected the "${label}" upload ("Upload failed. Please ` +
            'remove the file and try again."). The submission cannot be ' +
            'reviewed or submitted without it. This is an environment problem, ' +
            'not a locator one — check whether the suite\'s other submission ' +
            'specs upload successfully right now.',
        );
      }
    }
  }

  getUploadField(fieldLabel: string): Locator {
    return this.page
      .locator(FileUpload.FILE_UPLOAD_SELECTORS.uploadField)
      .filter({ hasText: fieldLabel });
  }

  /** Name of the file attached to a single-file field (Manuscript / Cover Letter). */
  getAttachedFileName(fieldLabel: string): Locator {
    return this.getUploadField(fieldLabel).locator(
      FileUpload.FILE_UPLOAD_SELECTORS.attachedFileName,
    );
  }

  /**
   * The field's blocking validation message. Pre-rendered hidden, so assert with
   * `toBeVisible()` — text alone passes against the hidden node. Pass `message`
   * to pick one when a field carries several.
   */
  getFieldValidationError(fieldLabel: string, message?: string): Locator {
    const errors = this.getUploadField(fieldLabel).locator(
      FileUpload.FILE_UPLOAD_SELECTORS.fieldValidationError,
    );
    return message ? errors.filter({ hasText: message }) : errors;
  }

  /**
   * Rejected-filetype toast. Auto-dismisses after ~10s, so assert on it
   * immediately after the upload call returns.
   */
  getFiletypeError(fieldLabel: string): Locator {
    return this.getUploadField(fieldLabel).locator(
      FileUpload.FILE_UPLOAD_SELECTORS.filetypeError,
    );
  }

  /** Detach the file from a single-file field (Manuscript File / Cover Letter). */
  async removeFile(fieldLabel: string): Promise<void> {
    this.logger.action(`Removing the file attached to ${fieldLabel}`);
    const field = this.getUploadField(fieldLabel);
    await field
      .locator(FileUpload.FILE_UPLOAD_SELECTORS.removeFileBtn)
      .click();
    await this.getAttachedFileName(fieldLabel).waitFor({ state: 'hidden' });
  }

  // ---------------------------------------------------------------------------
  // Other Files (multi-file list)
  // ---------------------------------------------------------------------------

  /** Every row currently listed under Other Files. */
  get otherFileRows(): Locator {
    return this.getUploadField(FileUpload.FIELD_LABELS.OTHER_FILES).locator(
      FileUpload.FILE_UPLOAD_SELECTORS.otherFileRow,
    );
  }

  getOtherFileRow(fileName: string): Locator {
    return this.otherFileRows.filter({
      has: this.page.locator(
        `${FileUpload.FILE_UPLOAD_SELECTORS.otherFileTitle}[title="${fileName}"]`,
      ),
    });
  }

  /**
   * Attach one or more files to Other Files in a single file-chooser round, the
   * way the platform allows them to be picked together.
   */
  async uploadOtherFiles(...fileNames: string[]): Promise<void> {
    this.logger.action(`Uploading other file(s): ${fileNames.join(', ')}`);
    const fileChooserPromise = this.page.waitForEvent('filechooser');
    await this.clickUploadButton('Add Other Files');
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles(fileNames.map((name) => this.filePath(name)));
    await this.waitForUploadToComplete();
    for (const fileName of fileNames) {
      await this.getOtherFileRow(fileName).waitFor({ state: 'visible' });
    }
  }

  async removeOtherFile(fileName: string): Promise<void> {
    this.logger.action(`Removing other file: ${fileName}`);
    const row = this.getOtherFileRow(fileName);
    await row
      .getByRole('button', { name: `Remove file ${fileName} from the list` })
      .click();
    await row.waitFor({ state: 'detached' });
  }

  /** Pick a designation ("Other files for Editors only", …) for one Other file. */
  async selectOtherFileDesignation(
    fileName: string,
    designation: string,
  ): Promise<void> {
    this.logger.action(`Setting designation "${designation}" on ${fileName}`);
    const row = this.getOtherFileRow(fileName);
    await this.openOtherFileDesignation(fileName);
    await row
      .locator(FileUpload.FILE_UPLOAD_SELECTORS.designationOption)
      .filter({ hasText: designation })
      .first()
      .click();
    await this.getOtherFileDesignation(fileName).waitFor({ state: 'visible' });
  }

  /** Opens one Other file's designation dropdown, e.g. to read its options. */
  async openOtherFileDesignation(fileName: string): Promise<void> {
    await this.getOtherFileRow(fileName)
      .locator(FileUpload.FILE_UPLOAD_SELECTORS.designationDropdown)
      .click();
  }

  /**
   * The designation set on one Other file. Absent while the row still shows its
   * placeholder, so it doubles as an "is it set?" check.
   */
  getOtherFileDesignation(fileName: string): Locator {
    return this.getOtherFileRow(fileName).locator(
      FileUpload.FILE_UPLOAD_SELECTORS.designationLabel,
    );
  }

  /**
   * Drag one Other file above another.
   *
   * Stepped mouse drag, not `dragTo()` — this list ignores dragTo entirely, and
   * a single jump doesn't register either; the intermediate moves matter.
   */
  async dragOtherFileAbove(
    fileName: string,
    targetFileName: string,
  ): Promise<void> {
    this.logger.action(`Dragging ${fileName} above ${targetFileName}`);
    const handle = this.getOtherFileRow(fileName).locator(
      FileUpload.FILE_UPLOAD_SELECTORS.dragHandle,
    );
    const target = this.getOtherFileRow(targetFileName);
    const from = await handle.boundingBox();
    const to = await target.boundingBox();
    if (!from || !to) {
      throw new Error(
        `Cannot drag ${fileName} above ${targetFileName} — a row has no bounding box.`,
      );
    }
    const startX = from.x + from.width / 2;
    const startY = from.y + from.height / 2;
    await this.page.mouse.move(startX, startY);
    await this.page.mouse.down();
    for (let step = 1; step <= FileUpload.DRAG_STEPS; step++) {
      await this.page.mouse.move(
        startX,
        startY + ((to.y - from.y) * step) / FileUpload.DRAG_STEPS,
        { steps: 2 },
      );
      // The list needs a beat between moves to process each dragover.
      await this.page.waitForTimeout(FileUpload.DRAG_STEP_PAUSE);
    }
    // Land just above the target row so the list drops it in front.
    await this.page.mouse.move(to.x + 20, to.y - 6);
    await this.page.waitForTimeout(FileUpload.DRAG_STEP_PAUSE);
    await this.page.mouse.up();
    // A row's text is "<name> <TYPE> <size>", so match on the name only.
    await expect(this.otherFileNames.first()).toContainText(fileName);
  }

  /**
   * Other Files name cells, in display order. Text is "<name> <TYPE> <size>", so
   * assert with `toContainText`, not `toHaveText`.
   */
  get otherFileNames(): Locator {
    return this.otherFileRows.locator(
      FileUpload.FILE_UPLOAD_SELECTORS.otherFileName,
    );
  }

  /** The designation options offered for one Other file (dropdown must be open). */
  getOtherFileDesignationOptions(fileName: string): Locator {
    return this.getOtherFileRow(fileName).locator(
      FileUpload.FILE_UPLOAD_SELECTORS.designationOption,
    );
  }

  /**
   * Choose a file the field rejects. Does NOT wait for an upload — none starts,
   * and waiting would burn the ~10s window the rejection toast is visible for.
   */
  async chooseFile(fileName: string, buttonText: string): Promise<void> {
    this.logger.action(`Choosing ${fileName} for ${buttonText}`);
    await this.uploadFile(fileName, buttonText);
  }

  private filePath(fileName: string): string {
    return path.join(process.cwd(), `tests/system/fixtures/files/${fileName}`);
  }
}
