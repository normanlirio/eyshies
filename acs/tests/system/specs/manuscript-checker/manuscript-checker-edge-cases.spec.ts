import path from 'path';
import { expect } from '@playwright/test';
import { test } from '@/system/fixtures/types/interfaces';
import ManuscriptChecker from '@/system/pages/ManuscriptChecker';
import {
  CHECKER_JOURNALS,
  checkerJournal,
  rejectedManuscript,
} from '@/system/fixtures/journal-config/manuscript-checker-journals';

const MANUSCRIPT = path.resolve(
  __dirname,
  '../../fixtures/files/manuscript.docx',
);

const OL = checkerJournal('ol');
const SE = checkerJournal('se');
const JO = checkerJournal('jo');

/** Uploads start AI reading, so these run longer than the 150s default. */
const EDGE_CASE_TIMEOUT = 300_000;

test.describe('Manuscript checker - rejected manuscript files', () => {
  // One real PDF per batch0 journal. The checker takes DOC, DOCX, TEX and ZIP
  // only, so each of these must be refused rather than uploaded.
  for (const journal of CHECKER_JOURNALS) {
    test(`should reject a PDF manuscript for ${journal.title}`, async ({
      pageManager,
    }) => {
      test.setTimeout(EDGE_CASE_TIMEOUT);
      const checker = pageManager.manuscriptChecker;

      await checker.navigateToJournal(journal.code);
      await checker.uploadManuscript(rejectedManuscript(journal.code));

      await expect(checker.uploadError).toHaveText(
        ManuscriptChecker.ERRORS.INVALID_FILE_TYPE,
      );
      await expect(checker.attachedManuscriptName).toHaveCount(0);
    });
  }

  test('should accept a DOCX after a rejected PDF', async ({ pageManager }) => {
    test.setTimeout(EDGE_CASE_TIMEOUT);
    const checker = pageManager.manuscriptChecker;

    await checker.navigateToJournal(OL.code);
    await checker.uploadManuscript(rejectedManuscript(OL.code));
    await expect(checker.uploadError).toBeVisible();

    // The rejected file leaves the drop area in place, so the user can retry.
    await checker.uploadManuscript(MANUSCRIPT);

    await expect(checker.attachedManuscriptName).toHaveText(
      path.basename(MANUSCRIPT),
    );
    await expect(checker.uploadError).toHaveCount(0);
  });
});

test.describe('Manuscript checker - blocked checks', () => {
  test('should block the check when no manuscript is uploaded', async ({
    pageManager,
  }) => {
    test.setTimeout(EDGE_CASE_TIMEOUT);
    const checker = pageManager.manuscriptChecker;

    await checker.navigateToJournal(OL.code);
    await checker.selectManuscriptType(OL.title, OL.manuscriptType);
    await checker.selectAssessmentArea(ManuscriptChecker.AREAS.SCOPE);
    await checker.checkManuscriptButton.click();

    await expect(
      checker.getValidationError(ManuscriptChecker.ERRORS.MANUSCRIPT_REQUIRED),
    ).toBeVisible();
    await expect(checker.results).toHaveCount(0);
  });

  test('should block the check when no assessment area is selected', async ({
    pageManager,
  }) => {
    test.setTimeout(EDGE_CASE_TIMEOUT);
    const checker = pageManager.manuscriptChecker;

    await checker.navigateToJournal(OL.code);
    await checker.uploadManuscript(MANUSCRIPT);
    await checker.selectManuscriptType(OL.title, OL.manuscriptType);
    await checker.checkManuscriptButton.click();

    await expect(
      checker.getValidationError(ManuscriptChecker.ERRORS.AREA_REQUIRED),
    ).toBeVisible();
    await expect(checker.results).toHaveCount(0);
  });

  test('should block the check when a journal has no manuscript type', async ({
    pageManager,
  }) => {
    test.setTimeout(EDGE_CASE_TIMEOUT);
    const checker = pageManager.manuscriptChecker;

    await checker.navigateToJournal(OL.code);
    await checker.uploadManuscript(MANUSCRIPT);
    await checker.selectAssessmentArea(ManuscriptChecker.AREAS.SCOPE);
    await checker.addJournal(SE.title);

    // Only the first journal gets a type; the one just added is left blank.
    await checker.selectManuscriptType(OL.title, OL.manuscriptType);
    await checker.checkManuscriptButton.click();

    await expect(checker.manuscriptTypeError).toHaveText(
      ManuscriptChecker.ERRORS.TYPE_REQUIRED,
    );
    await expect(checker.results).toHaveCount(0);

    // Filling the gap clears the error on its own — no second click needed.
    await checker.selectManuscriptType(SE.title, SE.manuscriptType);
    await expect(checker.manuscriptTypeError).toBeHidden();
  });

  test('should block the check again once the manuscript is removed', async ({
    pageManager,
  }) => {
    test.setTimeout(EDGE_CASE_TIMEOUT);
    const checker = pageManager.manuscriptChecker;

    await checker.navigateToJournal(OL.code);
    await checker.uploadManuscript(MANUSCRIPT);
    await checker.selectManuscriptType(OL.title, OL.manuscriptType);
    await checker.selectAssessmentArea(ManuscriptChecker.AREAS.SCOPE);

    await checker.removeManuscript();
    await checker.checkManuscriptButton.click();

    await expect(
      checker.getValidationError(ManuscriptChecker.ERRORS.MANUSCRIPT_REQUIRED),
    ).toBeVisible();
    await expect(checker.results).toHaveCount(0);
  });
});

test.describe('Manuscript checker - journal slots', () => {
  test('should not offer a journal that is already in a slot', async ({
    pageManager,
  }) => {
    test.setTimeout(EDGE_CASE_TIMEOUT);
    const checker = pageManager.manuscriptChecker;

    await checker.navigateToJournal(OL.code);
    await checker.openJournalPicker();

    expect(await checker.getPickerJournalTitles()).not.toContain(OL.title);
  });

  test('should filter the journal picker by search', async ({
    pageManager,
  }) => {
    test.setTimeout(EDGE_CASE_TIMEOUT);
    const checker = pageManager.manuscriptChecker;

    await checker.navigateToJournal(OL.code);
    await checker.openJournalPicker();
    await checker.searchJournals('Sensors');

    await expect
      .poll(() => checker.getPickerJournalTitles())
      .toEqual([SE.title]);
  });

  test('should replace the journal in a slot', async ({ pageManager }) => {
    test.setTimeout(EDGE_CASE_TIMEOUT);
    const checker = pageManager.manuscriptChecker;

    await checker.navigateToJournal(OL.code);
    await checker.replaceJournal(OL.title, JO.title);

    expect(await checker.getSlotJournalTitles()).toEqual([JO.title]);
  });

  test('should remove an added journal', async ({ pageManager }) => {
    test.setTimeout(EDGE_CASE_TIMEOUT);
    const checker = pageManager.manuscriptChecker;

    await checker.navigateToJournal(OL.code);
    await checker.addJournal(SE.title);
    expect(await checker.getSlotJournalTitles()).toEqual([OL.title, SE.title]);

    await checker.removeJournal(SE.title);

    expect(await checker.getSlotJournalTitles()).toEqual([OL.title]);
  });
});
