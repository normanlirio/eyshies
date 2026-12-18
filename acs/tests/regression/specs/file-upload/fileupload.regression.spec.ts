import { test } from '@regression/fixtures/regression.fixture';
import { expect } from '@playwright/test';
import {
  AuthorInfoRowsActions,
  ManuscriptTypeEnum,
  ModalActions,
} from '@fixtures/types/enums';
import {
  ALL_OTHER_FILE_DESIGNATIONS,
  EXTRACTED_ALT_MANUSCRIPT,
  TITLE_ONLY_MANUSCRIPT_TITLE,
  AUTHOR_FORM_FIELDS,
  OTHER_FILE_DESIGNATIONS,
  EXTRACTED_AUTHORS,
  EXTRACTED_FUNDERS,
  EXTRACTED_MANUSCRIPT_INFO,
  INVALID_FILETYPE_ERROR,
  UPLOAD_FILES,
} from '@fixtures/specfile-testdata/file-upload';
import { FileUpload as FileUploadSection } from '@/system/pages/submission/sections/FileUpload';
import { JOURNAL_PATHS } from '@fixtures/journal-config/journal-configs';
import { PageManager } from '@utils/PageManager';
import { trace } from '@utils/traceability';

const { FIELD_LABELS, ERRORS } = FileUploadSection;

// Every test carries three tags: its Test Case ID from
// ACS_Test_Cases_Documentation.csv (@TC_056 …), the suite it belongs to
// (@regression), and whether it exercises the happy path (@positive) or a
// rejection/validation path (@negative). The id is the traceability link back
// to the CSV — keep the two in step when adding or renaming a test.
// Run one case, or one slice, with:
//   npx playwright test --project=regression --grep '@TC_056'
//   npx playwright test --project=regression --grep '@negative'
// Verified on Playwright 1.63: --grep does not filter out the setup-auth
// dependency, so the login still runs and auth.json is populated.

// The manuscript upload kicks off an AI extraction pass that fills Manuscript
// Information / Author Information / Funding Information. It routinely takes
// well over a minute, which is longer than the 150s default test timeout leaves
// room for once the upload itself is accounted for.
const EXTRACTION_TIMEOUT = 300_000;

/**
 * Opens a fresh ACS-ES draft on the given manuscript type. Mirrors the
 * beforeEach + type selection the sibling regression suites do.
 */
async function openDraft(
  pageManager: PageManager,
  manuscriptType: ManuscriptTypeEnum,
) {
  await pageManager.manuscriptManager.manuscriptType.waitForReady();
  await pageManager.manuscriptManager.manuscriptType.selectManuscriptType(
    manuscriptType,
  );
}

// -----------------------------------------------------------------------------
// The cases below each open their own draft and are independent of one another,
// so they run as a plain describe — one failure must not skip the rest.
// -----------------------------------------------------------------------------
test.describe('Regression - File Upload - uploading files', () => {
  test.beforeEach(async ({ pageManager }) => {
    await pageManager.home.navigateTo(JOURNAL_PATHS.ACS_ES);
    await openDraft(pageManager, ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS);
  });

  test(
    'should upload a cover letter',
    trace('TC_056', {
      suite: 'regression',
      kind: 'positive',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      const fileUpload =
        pageManager.manuscriptManager.additionsCorrections.fileUpload;

      await test.step('Upload the cover letter', async () => {
        await fileUpload.uploadCoverLetter(
          UPLOAD_FILES.COVER_LETTER,
          'Add Cover Letter',
        );
      });

      await test.step('Verify the cover letter is attached', async () => {
        await expect(
          fileUpload.getAttachedFileName(FIELD_LABELS.COVER_LETTER),
        ).toHaveText(UPLOAD_FILES.COVER_LETTER);
      });
    },
  );

  test(
    'should add a single file under Other Files',
    trace('TC_057', { suite: 'regression', kind: 'positive' }),
    async ({ pageManager }) => {
      const fileUpload =
        pageManager.manuscriptManager.additionsCorrections.fileUpload;

      await test.step('Add one other file', async () => {
        await fileUpload.uploadOtherFiles(UPLOAD_FILES.OTHER_FILE_1);
      });

      await test.step('Verify it is the only file listed', async () => {
        await expect(fileUpload.otherFileRows).toHaveCount(1);
        await expect(
          fileUpload.getOtherFileRow(UPLOAD_FILES.OTHER_FILE_1),
        ).toBeVisible();
      });
    },
  );

  test(
    'should add multiple files under Other Files',
    trace('TC_058', { suite: 'regression', kind: 'positive' }),
    async ({ pageManager }) => {
      const fileUpload =
        pageManager.manuscriptManager.additionsCorrections.fileUpload;

      await test.step('Add two other files', async () => {
        await fileUpload.uploadOtherFiles(
          UPLOAD_FILES.OTHER_FILE_1,
          UPLOAD_FILES.OTHER_FILE_2,
        );
      });

      await test.step('Verify both files are listed', async () => {
        await expect(fileUpload.otherFileRows).toHaveCount(2);
        await expect(
          fileUpload.getOtherFileRow(UPLOAD_FILES.OTHER_FILE_1),
        ).toBeVisible();
        await expect(
          fileUpload.getOtherFileRow(UPLOAD_FILES.OTHER_FILE_2),
        ).toBeVisible();
      });
    },
  );

  test(
    'should replace an uploaded manuscript file with a different one',
    trace('TC_059', { suite: 'regression', kind: 'positive' }),
    async ({ pageManager }) => {
      const fileUpload =
        pageManager.manuscriptManager.additionsCorrections.fileUpload;
      const field = FIELD_LABELS.MANUSCRIPT_FILE;

      await test.step('Upload a manuscript', async () => {
        await fileUpload.uploadManuscript(
          UPLOAD_FILES.MANUSCRIPT,
          'Add Manuscript File',
        );
        await expect(fileUpload.getAttachedFileName(field)).toHaveText(
          UPLOAD_FILES.MANUSCRIPT,
        );
      });

      await test.step('Delete it and upload a different one', async () => {
        await fileUpload.removeFile(field);
        await fileUpload.uploadManuscript(
          UPLOAD_FILES.MANUSCRIPT_WITH_FUNDING,
          'Add Manuscript File',
        );
      });

      await test.step('Verify only the replacement is attached', async () => {
        await expect(fileUpload.getAttachedFileName(field)).toHaveText(
          UPLOAD_FILES.MANUSCRIPT_WITH_FUNDING,
        );
        await expect(fileUpload.getAttachedFileName(field)).toHaveCount(1);
      });
    },
  );

  test(
    'should remove a deleted Other file from the list',
    trace('TC_060', { suite: 'regression', kind: 'positive' }),
    async ({ pageManager }) => {
      const fileUpload =
        pageManager.manuscriptManager.additionsCorrections.fileUpload;

      await test.step('Add two other files', async () => {
        await fileUpload.uploadOtherFiles(
          UPLOAD_FILES.OTHER_FILE_1,
          UPLOAD_FILES.OTHER_FILE_2,
        );
      });

      await test.step('Delete the first one', async () => {
        await fileUpload.removeOtherFile(UPLOAD_FILES.OTHER_FILE_1);
      });

      await test.step('Verify only the other file remains', async () => {
        await expect(fileUpload.otherFileRows).toHaveCount(1);
        await expect(
          fileUpload.getOtherFileRow(UPLOAD_FILES.OTHER_FILE_1),
        ).toBeHidden();
        await expect(
          fileUpload.getOtherFileRow(UPLOAD_FILES.OTHER_FILE_2),
        ).toBeVisible();
      });
    },
  );

  // The platform rejects the file before any upload starts and shows a danger
  // toast inside the field. Only the Manuscript File and Cover Letter fields
  // enforce this in the form — Other Files accepts any extension here and is
  // rejected downstream by the platform, so it is deliberately not asserted.
  for (const field of [
    {
      tc: 'TC_061',
      label: FIELD_LABELS.MANUSCRIPT_FILE,
      button: 'Add Manuscript File',
    },
    {
      tc: 'TC_062',
      label: FIELD_LABELS.COVER_LETTER,
      button: 'Add Cover Letter',
    },
  ]) {
    test(
      `should reject an invalid file extension for ${field.label}`,
      trace(field.tc, {
        suite: 'regression',
        kind: 'negative',
        priority: 'high',
      }),
      async ({ pageManager }) => {
        const fileUpload =
          pageManager.manuscriptManager.additionsCorrections.fileUpload;

        await test.step(`Choose a .png for ${field.label}`, async () => {
          await fileUpload.chooseFile(
            UPLOAD_FILES.INVALID_EXTENSION,
            field.button,
          );
        });

        await test.step('Verify the filetype is rejected', async () => {
          // The toast auto-dismisses after ~10s, so assert it first.
          await expect(fileUpload.getFiletypeError(field.label)).toContainText(
            INVALID_FILETYPE_ERROR,
          );
          await expect(
            fileUpload.getAttachedFileName(field.label),
          ).toBeHidden();
        });
      },
    );
  }
});

test.describe('Regression - File Upload - Other Files designations', () => {
  test.beforeEach(async ({ pageManager }) => {
    await pageManager.home.navigateTo(JOURNAL_PATHS.ACS_ES);
    await openDraft(pageManager, ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS);
  });

  test(
    'should offer every designation for an Other file',
    trace('TC_063', { suite: 'regression', kind: 'positive' }),
    async ({ pageManager }) => {
      const fileUpload =
        pageManager.manuscriptManager.additionsCorrections.fileUpload;

      await test.step('Add one other file', async () => {
        await fileUpload.uploadOtherFiles(UPLOAD_FILES.OTHER_FILE_1);
      });

      await test.step('Verify its designation dropdown lists every option', async () => {
        await fileUpload.openOtherFileDesignation(UPLOAD_FILES.OTHER_FILE_1);
        await expect(
          fileUpload.getOtherFileDesignationOptions(UPLOAD_FILES.OTHER_FILE_1),
        ).toHaveText([...ALL_OTHER_FILE_DESIGNATIONS]);
      });
    },
  );

  test(
    'should set a designation on an Other file',
    trace('TC_064', { suite: 'regression', kind: 'positive' }),
    async ({ pageManager }) => {
      const fileUpload =
        pageManager.manuscriptManager.additionsCorrections.fileUpload;

      await test.step('Add one other file', async () => {
        await fileUpload.uploadOtherFiles(UPLOAD_FILES.OTHER_FILE_1);
        // Until a designation is picked the row shows a placeholder instead.
        await expect(
          fileUpload.getOtherFileDesignation(UPLOAD_FILES.OTHER_FILE_1),
        ).toBeHidden();
      });

      await test.step('Give it a designation', async () => {
        await fileUpload.selectOtherFileDesignation(
          UPLOAD_FILES.OTHER_FILE_1,
          OTHER_FILE_DESIGNATIONS.EDITORS_ONLY,
        );
      });

      await test.step('Verify the designation is shown on the row', async () => {
        await expect(
          fileUpload.getOtherFileDesignation(UPLOAD_FILES.OTHER_FILE_1),
        ).toHaveText(OTHER_FILE_DESIGNATIONS.EDITORS_ONLY);
      });
    },
  );

  test(
    'should block Review Submission while an Other file has no designation',
    trace('TC_065', {
      suite: 'regression',
      kind: 'negative',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      const workflow = pageManager.manuscriptManager.additionsCorrections;
      const fileUpload = workflow.fileUpload;
      const designationError = fileUpload.getFieldValidationError(
        FIELD_LABELS.OTHER_FILES,
        ERRORS.DESIGNATION_REQUIRED,
      );

      await test.step('Add two other files and designate only the first', async () => {
        await fileUpload.uploadOtherFiles(
          UPLOAD_FILES.OTHER_FILE_1,
          UPLOAD_FILES.OTHER_FILE_2,
        );
        await fileUpload.selectOtherFileDesignation(
          UPLOAD_FILES.OTHER_FILE_1,
          OTHER_FILE_DESIGNATIONS.EDITORS_ONLY,
        );
      });

      await test.step('Attempt to continue to Review Submission', async () => {
        await workflow.clickReviewSubmission();
      });

      await test.step('Verify the missing designation is flagged', async () => {
        // One designated file is not enough — the message covers the whole list.
        await expect(designationError).toBeVisible();
      });

      await test.step('Designate the remaining file and verify the error clears', async () => {
        await fileUpload.selectOtherFileDesignation(
          UPLOAD_FILES.OTHER_FILE_2,
          OTHER_FILE_DESIGNATIONS.SI_PUBLICATION,
        );
        await expect(designationError).toBeHidden();
      });
    },
  );
});

test.describe('Regression - File Upload - Other Files list behaviour', () => {
  test.beforeEach(async ({ pageManager }) => {
    await pageManager.home.navigateTo(JOURNAL_PATHS.ACS_ES);
    await openDraft(pageManager, ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS);
  });

  test(
    'should append to the list when files are added in separate rounds',
    trace('TC_066', { suite: 'regression', kind: 'positive' }),
    async ({ pageManager }) => {
      const fileUpload =
        pageManager.manuscriptManager.additionsCorrections.fileUpload;

      await test.step('Add the first file and designate it', async () => {
        await fileUpload.uploadOtherFiles(UPLOAD_FILES.OTHER_FILE_1);
        await fileUpload.selectOtherFileDesignation(
          UPLOAD_FILES.OTHER_FILE_1,
          OTHER_FILE_DESIGNATIONS.EDITORS_ONLY,
        );
      });

      await test.step('Add a second file in its own round', async () => {
        await fileUpload.uploadOtherFiles(UPLOAD_FILES.OTHER_FILE_2);
      });

      await test.step('Verify it was added alongside the first, not in place of it', async () => {
        await expect(fileUpload.otherFileRows).toHaveCount(2);
        // The first file keeps the designation it was already given.
        await expect(
          fileUpload.getOtherFileDesignation(UPLOAD_FILES.OTHER_FILE_1),
        ).toHaveText(OTHER_FILE_DESIGNATIONS.EDITORS_ONLY);
      });
    },
  );

  test(
    'should ignore an Other file that is already in the list',
    trace('TC_067', { suite: 'regression', kind: 'negative' }),
    async ({ pageManager }) => {
      const fileUpload =
        pageManager.manuscriptManager.additionsCorrections.fileUpload;

      await test.step('Add the same file twice', async () => {
        await fileUpload.uploadOtherFiles(UPLOAD_FILES.OTHER_FILE_1);
        await fileUpload.uploadOtherFiles(UPLOAD_FILES.OTHER_FILE_1);
      });

      await test.step('Verify it is listed once, with no error raised', async () => {
        // Re-adding a name already in this list is silently ignored — unlike
        // reusing a name from another field, which does raise an error.
        await expect(fileUpload.otherFileRows).toHaveCount(1);
        await expect(
          fileUpload.getFieldValidationError(
            FIELD_LABELS.OTHER_FILES,
            ERRORS.DUPLICATE_FILE,
          ),
        ).toBeHidden();
      });
    },
  );

  // The duplicate-name rule spans the whole submission, not just one field, so
  // it is checked against both single-file fields.
  for (const source of [
    {
      tc: 'TC_068',
      label: FIELD_LABELS.COVER_LETTER,
      file: UPLOAD_FILES.COVER_LETTER,
      button: 'Add Cover Letter',
    },
    {
      tc: 'TC_113',
      label: FIELD_LABELS.MANUSCRIPT_FILE,
      file: UPLOAD_FILES.MANUSCRIPT,
      button: 'Add Manuscript File',
    },
  ]) {
    test(
      `should reject an Other file whose name is already used by the ${source.label}`,
      trace(source.tc, { suite: 'regression', kind: 'negative' }),
      async ({ pageManager }) => {
        const fileUpload =
          pageManager.manuscriptManager.additionsCorrections.fileUpload;

        await test.step(`Upload the ${source.label}`, async () => {
          await fileUpload.uploadManuscript(source.file, source.button);
        });

        await test.step('Add the same document under Other Files', async () => {
          await fileUpload.uploadOtherFiles(source.file);
        });

        await test.step('Verify the duplicate name is flagged', async () => {
          // This one surfaces straight away — no Review Submission needed.
          await expect(
            fileUpload.getFieldValidationError(
              FIELD_LABELS.OTHER_FILES,
              ERRORS.DUPLICATE_FILE,
            ),
          ).toBeVisible();
        });
      },
    );
  }

  test(
    'should change a designation that was already set',
    trace('TC_114', { suite: 'regression', kind: 'positive' }),
    async ({ pageManager }) => {
      const fileUpload =
        pageManager.manuscriptManager.additionsCorrections.fileUpload;

      await test.step('Add two other files and designate the first', async () => {
        await fileUpload.uploadOtherFiles(
          UPLOAD_FILES.OTHER_FILE_1,
          UPLOAD_FILES.OTHER_FILE_2,
        );
        await fileUpload.selectOtherFileDesignation(
          UPLOAD_FILES.OTHER_FILE_1,
          OTHER_FILE_DESIGNATIONS.EDITORS_ONLY,
        );
      });

      await test.step('Pick a different designation for it', async () => {
        await fileUpload.selectOtherFileDesignation(
          UPLOAD_FILES.OTHER_FILE_1,
          OTHER_FILE_DESIGNATIONS.SI_REVIEW_ONLY,
        );
      });

      await test.step('Verify it was replaced, and the other row untouched', async () => {
        await expect(
          fileUpload.getOtherFileDesignation(UPLOAD_FILES.OTHER_FILE_1),
        ).toHaveText(OTHER_FILE_DESIGNATIONS.SI_REVIEW_ONLY);
        await expect(
          fileUpload.getOtherFileDesignation(UPLOAD_FILES.OTHER_FILE_2),
        ).toBeHidden();
      });
    },
  );

  test(
    'should reorder Other Files by dragging one above another',
    trace('TC_115', { suite: 'regression', kind: 'positive' }),
    async ({ pageManager }) => {
      const fileUpload =
        pageManager.manuscriptManager.additionsCorrections.fileUpload;

      await test.step('Add two other files and designate the second', async () => {
        await fileUpload.uploadOtherFiles(
          UPLOAD_FILES.OTHER_FILE_1,
          UPLOAD_FILES.OTHER_FILE_2,
        );
        await expect(fileUpload.otherFileNames).toContainText([
          UPLOAD_FILES.OTHER_FILE_1,
          UPLOAD_FILES.OTHER_FILE_2,
        ]);
        await fileUpload.selectOtherFileDesignation(
          UPLOAD_FILES.OTHER_FILE_2,
          OTHER_FILE_DESIGNATIONS.EDITORS_ONLY,
        );
      });

      await test.step('Drag the second file above the first', async () => {
        await fileUpload.dragOtherFileAbove(
          UPLOAD_FILES.OTHER_FILE_2,
          UPLOAD_FILES.OTHER_FILE_1,
        );
      });

      await test.step('Verify the order swapped and the designation moved with its file', async () => {
        await expect(fileUpload.otherFileNames).toContainText([
          UPLOAD_FILES.OTHER_FILE_2,
          UPLOAD_FILES.OTHER_FILE_1,
        ]);
        await expect(
          fileUpload.getOtherFileDesignation(UPLOAD_FILES.OTHER_FILE_2),
        ).toHaveText(OTHER_FILE_DESIGNATIONS.EDITORS_ONLY);
      });
    },
  );

  test(
    'should not flag Other Files when none were added',
    trace('TC_116', { suite: 'regression', kind: 'positive' }),
    async ({ pageManager }) => {
      const workflow = pageManager.manuscriptManager.additionsCorrections;
      const fileUpload = workflow.fileUpload;

      await test.step('Upload only the two required files', async () => {
        await fileUpload.uploadManuscript(
          UPLOAD_FILES.MANUSCRIPT,
          'Add Manuscript File',
        );
        await fileUpload.uploadCoverLetter(
          UPLOAD_FILES.COVER_LETTER,
          'Add Cover Letter',
        );
      });

      await test.step('Continue to Review Submission', async () => {
        await workflow.clickReviewSubmission();
      });

      await test.step('Verify Other Files raises nothing — it is optional', async () => {
        // Other sections still block the submission (authors, required fields);
        // this asserts only that an empty Other Files list is not one of them.
        await expect(
          fileUpload.getFieldValidationError(FIELD_LABELS.OTHER_FILES),
        ).toHaveCount(0);
      });
    },
  );

  test(
    'should empty the list when every Other file is deleted',
    trace('TC_069', { suite: 'regression', kind: 'positive' }),
    async ({ pageManager }) => {
      const fileUpload =
        pageManager.manuscriptManager.additionsCorrections.fileUpload;

      await test.step('Add two other files', async () => {
        await fileUpload.uploadOtherFiles(
          UPLOAD_FILES.OTHER_FILE_1,
          UPLOAD_FILES.OTHER_FILE_2,
        );
      });

      await test.step('Delete both', async () => {
        await fileUpload.removeOtherFile(UPLOAD_FILES.OTHER_FILE_1);
        await fileUpload.removeOtherFile(UPLOAD_FILES.OTHER_FILE_2);
      });

      await test.step('Verify no files remain listed', async () => {
        await expect(fileUpload.otherFileRows).toHaveCount(0);
      });
    },
  );
});

test.describe('Regression - File Upload - deleting a required file', () => {
  test.beforeEach(async ({ pageManager }) => {
    await pageManager.home.navigateTo(JOURNAL_PATHS.ACS_ES);
    await openDraft(pageManager, ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS);
    const fileUpload =
      pageManager.manuscriptManager.additionsCorrections.fileUpload;
    await fileUpload.uploadManuscript(
      UPLOAD_FILES.MANUSCRIPT,
      'Add Manuscript File',
    );
    await fileUpload.uploadCoverLetter(
      UPLOAD_FILES.COVER_LETTER,
      'Add Cover Letter',
    );
  });

  for (const field of [
    {
      tc: 'TC_070',
      label: FIELD_LABELS.MANUSCRIPT_FILE,
      file: UPLOAD_FILES.MANUSCRIPT,
      error: ERRORS.MANUSCRIPT_REQUIRED,
    },
    {
      tc: 'TC_071',
      label: FIELD_LABELS.COVER_LETTER,
      file: UPLOAD_FILES.COVER_LETTER,
      error: ERRORS.COVER_LETTER_REQUIRED,
    },
  ]) {
    test(
      `should block Review Submission after deleting the ${field.label}`,
      trace(field.tc, {
        suite: 'regression',
        kind: 'negative',
        priority: 'high',
      }),
      async ({ pageManager }) => {
        const workflow = pageManager.manuscriptManager.additionsCorrections;
        const fileUpload = workflow.fileUpload;

        await test.step(`Delete the uploaded ${field.label}`, async () => {
          await fileUpload.removeFile(field.label);
          await expect(
            fileUpload.getAttachedFileName(field.label),
          ).toBeHidden();
        });

        await test.step('Attempt to continue to Review Submission', async () => {
          await workflow.clickReviewSubmission();
        });

        await test.step('Verify the submission is blocked with an error', async () => {
          // Every validation message is pre-rendered hidden, so assert on the
          // visible node — matching the text alone proves nothing.
          await expect(
            fileUpload.getFieldValidationError(field.label),
          ).toBeVisible();
          await expect(
            fileUpload.getFieldValidationError(field.label),
          ).toHaveText(field.error);
        });
      },
    );
  }
});

test.describe('Regression - File Upload - extraction pre-populates the form', () => {
  test.beforeEach(async ({ pageManager }) => {
    await pageManager.home.navigateTo(JOURNAL_PATHS.ACS_ES);
  });

  test(
    'should pre-populate Manuscript Information from the uploaded manuscript',
    trace('TC_072', {
      suite: 'regression',
      kind: 'positive',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      test.setTimeout(EXTRACTION_TIMEOUT);
      // Additions and Corrections has no Abstract field — Article does, and this
      // case has to cover both the title and the abstract.
      await openDraft(pageManager, ManuscriptTypeEnum.ARTICLE);
      const article = pageManager.manuscriptManager.article;

      await test.step('Upload the manuscript', async () => {
        await article.fileUpload.uploadManuscript(
          UPLOAD_FILES.MANUSCRIPT,
          'Add Manuscript File',
        );
      });

      await test.step('Verify the title and abstract are pre-populated', async () => {
        await expect(article.manuscriptInfo.manuscriptTitle).toHaveValue(
          EXTRACTED_MANUSCRIPT_INFO.title,
        );
        await expect(article.manuscriptInfo.abstract).toHaveValue(
          new RegExp(EXTRACTED_MANUSCRIPT_INFO.abstract),
        );
      });
    },
  );

  test(
    'should pre-populate Author Information and affiliations from the uploaded manuscript',
    trace('TC_073', {
      suite: 'regression',
      kind: 'positive',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      test.setTimeout(EXTRACTION_TIMEOUT);
      await openDraft(
        pageManager,
        ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS,
      );
      const workflow = pageManager.manuscriptManager.additionsCorrections;
      const authorInfo = workflow.authorInfo;
      const { author, correspondingAuthor } = EXTRACTED_AUTHORS;

      await test.step('Upload the manuscript', async () => {
        await workflow.fileUpload.uploadManuscript(
          UPLOAD_FILES.MANUSCRIPT,
          'Add Manuscript File',
        );
      });

      await test.step('Verify both authors are pre-populated with their roles', async () => {
        await expect(authorInfo.getAuthorCard(author.fullName)).toContainText(
          author.role,
        );
        await expect(
          authorInfo.getAuthorCard(correspondingAuthor.fullName),
        ).toContainText(correspondingAuthor.role);
      });

      await test.step('Verify the corresponding author\'s details and affiliation', async () => {
        // The card is collapsed until it is opened for editing; email, names and
        // affiliation all live inside that form.
        await authorInfo.authorRowAction(
          correspondingAuthor.fullName,
          AuthorInfoRowsActions.EDIT,
        );
        const form = authorInfo.getAuthorForm({
          authorName: correspondingAuthor.fullName,
        });
        await expect(
          authorInfo.getFormFieldLocator(AUTHOR_FORM_FIELDS.EMAIL, {
            authorName: correspondingAuthor.fullName,
          }),
        ).toHaveValue(correspondingAuthor.email);
        await expect(
          authorInfo.getFormFieldLocator(AUTHOR_FORM_FIELDS.FIRST_NAME, {
            authorName: correspondingAuthor.fullName,
          }),
        ).toHaveValue(correspondingAuthor.firstName);
        await expect(
          authorInfo.getFormFieldLocator(AUTHOR_FORM_FIELDS.LAST_NAME, {
            authorName: correspondingAuthor.fullName,
          }),
        ).toHaveValue(correspondingAuthor.lastName);
        const affiliation = form.locator('.affiliation').first();
        await expect(affiliation).toContainText(
          correspondingAuthor.affiliation.organization,
        );
        await expect(affiliation).toContainText(
          correspondingAuthor.affiliation.department,
        );
        await expect(affiliation).toContainText(
          correspondingAuthor.affiliation.city,
        );
      });
    },
  );

  test(
    'should pre-populate Funding Information from the uploaded manuscript',
    trace('TC_074', {
      suite: 'regression',
      kind: 'positive',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      test.setTimeout(EXTRACTION_TIMEOUT);
      await openDraft(
        pageManager,
        ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS,
      );
      const workflow = pageManager.manuscriptManager.additionsCorrections;
      const fundingInfo = workflow.fundingInfo;

      await test.step('Upload a manuscript that declares its funders', async () => {
        await workflow.fileUpload.uploadManuscript(
          UPLOAD_FILES.MANUSCRIPT_WITH_FUNDING,
          'Add Manuscript File',
        );
      });

      await test.step('Verify each funder is pre-populated', async () => {
        for (const [index, funder] of EXTRACTED_FUNDERS.entries()) {
          await expect(fundingInfo.getFunder(index)).toHaveValue(funder);
        }
      });
    },
  );
  // Both halves of one rule: the extractor fills exactly what the document
  // provides and nothing it doesn't. Checked across the whole form, the only way
  // to see a MISSING section stay empty. On Article because it's the only
  // ACS-ES type here rendering every extractable field (A&C has no Abstract).

  test(
    'should pre-populate every section from a manuscript that declares all the details',
    trace('TC_109', {
      suite: 'regression',
      kind: 'positive',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      test.setTimeout(EXTRACTION_TIMEOUT);
      await openDraft(pageManager, ManuscriptTypeEnum.ARTICLE);
      const article = pageManager.manuscriptManager.article;
      const authorInfo = article.authorInfo;
      const { author, correspondingAuthor } = EXTRACTED_AUTHORS;

      await test.step('Upload a manuscript declaring title, abstract, authors and funding', async () => {
        await article.fileUpload.uploadManuscript(
          UPLOAD_FILES.MANUSCRIPT_WITH_FUNDING,
          'Add Manuscript File',
        );
      });

      await test.step('Verify Manuscript Information', async () => {
        await expect(article.manuscriptInfo.manuscriptTitle).toHaveValue(
          EXTRACTED_MANUSCRIPT_INFO.title,
        );
        await expect(article.manuscriptInfo.abstract).toHaveValue(
          new RegExp(EXTRACTED_MANUSCRIPT_INFO.abstract),
        );
      });

      await test.step('Verify Author Information', async () => {
        await expect(authorInfo.getAuthorCard(author.fullName)).toContainText(
          author.role,
        );
        await expect(
          authorInfo.getAuthorCard(correspondingAuthor.fullName),
        ).toContainText(correspondingAuthor.role);
      });

      await test.step('Verify the corresponding author\'s details and affiliation', async () => {
        // Email, names and affiliation live inside the card's edit form, which
        // is collapsed until the card is opened.
        await authorInfo.authorRowAction(
          correspondingAuthor.fullName,
          AuthorInfoRowsActions.EDIT,
        );
        const byName = { authorName: correspondingAuthor.fullName };
        await expect(
          authorInfo.getFormFieldLocator(AUTHOR_FORM_FIELDS.EMAIL, byName),
        ).toHaveValue(correspondingAuthor.email);
        await expect(
          authorInfo.getFormFieldLocator(AUTHOR_FORM_FIELDS.FIRST_NAME, byName),
        ).toHaveValue(correspondingAuthor.firstName);
        await expect(
          authorInfo.getFormFieldLocator(AUTHOR_FORM_FIELDS.LAST_NAME, byName),
        ).toHaveValue(correspondingAuthor.lastName);
        const affiliation = authorInfo
          .getAuthorForm(byName)
          .locator('.affiliation')
          .first();
        await expect(affiliation).toContainText(
          correspondingAuthor.affiliation.organization,
        );
        await expect(affiliation).toContainText(
          correspondingAuthor.affiliation.department,
        );
        await expect(affiliation).toContainText(
          correspondingAuthor.affiliation.city,
        );
      });

      await test.step('Verify Funding Information', async () => {
        for (const [index, funder] of EXTRACTED_FUNDERS.entries()) {
          await expect(article.fundingInfo.getFunder(index)).toHaveValue(
            funder,
          );
        }
      });
    },
  );

  test(
    'should leave every section the manuscript does not declare empty',
    trace('TC_110', {
      suite: 'regression',
      kind: 'negative',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      test.setTimeout(EXTRACTION_TIMEOUT);
      await openDraft(pageManager, ManuscriptTypeEnum.ARTICLE);
      const article = pageManager.manuscriptManager.article;

      await test.step('Upload a manuscript that declares only a title', async () => {
        await article.fileUpload.uploadManuscript(
          UPLOAD_FILES.MANUSCRIPT_TITLE_ONLY,
          'Add Manuscript File',
        );
      });

      await test.step('Wait for the extractor to finish by asserting the title it did find', async () => {
        // This assertion is what makes the empty checks below meaningful: the
        // title arriving proves extraction ran and wrote its results. Asserting
        // emptiness first would pass against a form that simply hasn't been
        // populated yet.
        await expect(article.manuscriptInfo.manuscriptTitle).toHaveValue(
          TITLE_ONLY_MANUSCRIPT_TITLE,
        );
      });

      await test.step('Verify nothing the manuscript never declared was filled in', async () => {
        await expect(article.manuscriptInfo.abstract).toHaveValue('');
        await expect(article.authorInfo.getAuthorForm()).toHaveCount(0);
        await expect(article.fundingInfo.getFunder(0)).toHaveValue('');
      });
    },
  );
  // ---------------------------------------------------------------------------
  // Re-uploading over a form that already holds data opens the
  // "How would you like to fill in the form?" modal, which is NOT shown on a
  // first upload onto an empty draft (there is nothing to override). The two
  // cases below cover its two branches.
  // ---------------------------------------------------------------------------

  test(
    'should re-populate the form when a re-upload overrides the existing data',
    trace('TC_111', {
      suite: 'regression',
      kind: 'positive',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      test.setTimeout(EXTRACTION_TIMEOUT);
      await openDraft(pageManager, ManuscriptTypeEnum.ARTICLE);
      const article = pageManager.manuscriptManager.article;
      const modal = pageManager.modal;

      await test.step('Upload the first manuscript and let it populate the form', async () => {
        await article.fileUpload.uploadManuscript(
          UPLOAD_FILES.MANUSCRIPT,
          'Add Manuscript File',
        );
        await expect(article.manuscriptInfo.manuscriptTitle).toHaveValue(
          EXTRACTED_MANUSCRIPT_INFO.title,
        );
      });

      await test.step('Replace it with a different manuscript', async () => {
        await article.fileUpload.removeFile(FIELD_LABELS.MANUSCRIPT_FILE);
        await article.fileUpload.uploadManuscript(
          UPLOAD_FILES.MANUSCRIPT_ALT,
          'Add Manuscript File',
        );
      });

      await test.step('Choose to override the existing form data', async () => {
        await expect(modal.uploadChoiceModal).toBeVisible();
        await modal.clickOverrideWithFileBtn();
        await modal.clickActionButton(ModalActions.CONTINUE);
      });

      await test.step('Verify every section now holds the new manuscript\'s values', async () => {
        await expect(article.manuscriptInfo.manuscriptTitle).toHaveValue(
          EXTRACTED_ALT_MANUSCRIPT.title,
        );
        await expect(article.manuscriptInfo.abstract).toHaveValue(
          new RegExp(EXTRACTED_ALT_MANUSCRIPT.abstract),
        );
        await expect(
          article.authorInfo.getAuthorCard(EXTRACTED_ALT_MANUSCRIPT.author),
        ).toBeVisible();
        await expect(
          article.authorInfo.getAuthorCard(
            EXTRACTED_ALT_MANUSCRIPT.correspondingAuthor,
          ),
        ).toBeVisible();
        await expect(article.fundingInfo.getFunder(0)).toHaveValue(
          EXTRACTED_ALT_MANUSCRIPT.funder,
        );
      });

      await test.step('Verify the first manuscript\'s authors are gone', async () => {
        await expect(
          article.authorInfo.getAuthorCard(EXTRACTED_AUTHORS.author.fullName),
        ).toBeHidden();
      });
    },
  );

  test(
    'should keep the existing form data when a re-upload is file-only',
    trace('TC_112', {
      suite: 'regression',
      kind: 'positive',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      test.setTimeout(EXTRACTION_TIMEOUT);
      await openDraft(pageManager, ManuscriptTypeEnum.ARTICLE);
      const article = pageManager.manuscriptManager.article;
      const modal = pageManager.modal;

      await test.step('Upload the first manuscript and let it populate the form', async () => {
        await article.fileUpload.uploadManuscript(
          UPLOAD_FILES.MANUSCRIPT,
          'Add Manuscript File',
        );
        await expect(article.manuscriptInfo.manuscriptTitle).toHaveValue(
          EXTRACTED_MANUSCRIPT_INFO.title,
        );
      });

      await test.step('Replace it with a different manuscript', async () => {
        await article.fileUpload.removeFile(FIELD_LABELS.MANUSCRIPT_FILE);
        await article.fileUpload.uploadManuscript(
          UPLOAD_FILES.MANUSCRIPT_ALT,
          'Add Manuscript File',
        );
      });

      await test.step('Choose to upload the file only', async () => {
        await expect(modal.uploadChoiceModal).toBeVisible();
        await modal.clickJustUploadBtn();
        await modal.clickActionButton(ModalActions.CONTINUE);
      });

      await test.step('Verify the new file is attached', async () => {
        await expect(
          article.fileUpload.getAttachedFileName(FIELD_LABELS.MANUSCRIPT_FILE),
        ).toHaveText(UPLOAD_FILES.MANUSCRIPT_ALT);
      });

      await test.step('Verify the form still holds the FIRST manuscript\'s values', async () => {
        await expect(article.manuscriptInfo.manuscriptTitle).toHaveValue(
          EXTRACTED_MANUSCRIPT_INFO.title,
        );
        await expect(article.manuscriptInfo.abstract).toHaveValue(
          new RegExp(EXTRACTED_MANUSCRIPT_INFO.abstract),
        );
        await expect(
          article.authorInfo.getAuthorCard(EXTRACTED_AUTHORS.author.fullName),
        ).toBeVisible();
        // Nothing from the replacement document leaked in.
        await expect(
          article.authorInfo.getAuthorCard(EXTRACTED_ALT_MANUSCRIPT.author),
        ).toBeHidden();
      });
    },
  );
});
