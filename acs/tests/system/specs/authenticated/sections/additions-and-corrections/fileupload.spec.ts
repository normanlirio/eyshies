import { test } from '../../../../fixtures/types/interfaces';
import { ManuscriptTypeEnum } from '@/system/fixtures/types/enums';
import {
  FILEUPLOAD_BUTTONS,
  FRESH_FORM_UPLOAD_BUTTONS,
  MANUSCRIPT_KEYWORDS,
} from '@/system/fixtures/specfile-testdata/acs-es';
import { expect } from '@playwright/test';
import { FileUpload } from '@/system/fixtures/types/types';
import { JOURNAL_PATHS } from '@/system/fixtures/journal-config/journal-configs';

// The per-field File Upload cases (Other Files, designations, deletions,
// extraction pre-population) live in the regression suite —
// tests/regression/specs/file-upload/fileupload.regression.spec.ts — so they
// report under the Regression line in the Slack summary. This spec keeps the
// original end-to-end walkthrough only.
test.describe.serial('Sections - File Upload', () => {
  test.beforeEach(async ({ pageManager }) => {
    await pageManager.home.navigateTo(JOURNAL_PATHS.ACS_ES);
  });

  test('should verify end to end for file upload', async ({ pageManager }) => {
    const workflow = pageManager.manuscriptManager.additionsCorrections;

    const fileUpload = workflow.fileUpload;
    const manuscriptTitle = workflow.manuscriptInfo;
    const authorInfo = workflow.authorInfo;
    await pageManager.manuscriptManager.manuscriptType.waitForReady();
    await pageManager.manuscriptManager.manuscriptType.selectManuscriptType(
      ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS,
    );
    // Upload manuscript.docx
    // Option 1: Using file chooser (when clicking upload button triggers file dialog)
    // Then:
    // Only the fields a FRESH form renders — FILEUPLOAD_BUTTONS also carries
    // the revision/resubmission-only "Add Response to Reviewers".
    for (const { button } of FRESH_FORM_UPLOAD_BUTTONS) {
      await expect(fileUpload.getUploadButtonByText(button)).toBeVisible();
    }

    const manuscriptFile: FileUpload = FILEUPLOAD_BUTTONS.find(
      (item) => item.type === 'manuscriptFile',
    )!;
    const coverLetter: FileUpload = FILEUPLOAD_BUTTONS.find(
      (item) => item.type === 'coverLetter',
    )!;

    await fileUpload.uploadManuscript(
      manuscriptFile.document,
      manuscriptFile.button,
    );

    await fileUpload.waitForVisibility(fileUpload.loaderAnimation, false);
    await fileUpload.waitForVisibility(fileUpload.uploadSuccessPopup, false);

    const uploadStatus = await fileUpload.verifyUploadSuccess();

    expect(uploadStatus.loaderHidden).toBeTruthy();
    expect(uploadStatus.popupHidden).toBeTruthy();

    await fileUpload.uploadCoverLetter(
      coverLetter.document,
      coverLetter.button,
    );

    await fileUpload.waitForVisibility(fileUpload.progressBar, false);

    const manuscriptFileChooserText = await fileUpload.getUploadButtonText(
      manuscriptFile.document,
    );
    const coverLetterFileChooserText = await fileUpload.getUploadButtonText(
      coverLetter.document,
    );

    expect(manuscriptFileChooserText).toBe(manuscriptFile.document);
    expect(coverLetterFileChooserText).toBe(coverLetter.document);

    //assert manuscript title
    await expect(manuscriptTitle.manuscriptTitle).toHaveValue(
      MANUSCRIPT_KEYWORDS.title,
    );

    await expect(
      authorInfo.getAuthorCard(MANUSCRIPT_KEYWORDS.author),
    ).toBeVisible();
    await expect(
      authorInfo.getAuthorCard(MANUSCRIPT_KEYWORDS.correspondingAuthor),
    ).toBeVisible();

    await expect(
      authorInfo.getAuthorCard(MANUSCRIPT_KEYWORDS.correspondingAuthor),
    ).toBeVisible();
  });
});
