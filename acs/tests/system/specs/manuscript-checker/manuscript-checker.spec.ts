import path from 'path';
import { expect } from '@playwright/test';
import { test } from '@/system/fixtures/types/interfaces';
import ManuscriptChecker from '@/system/pages/ManuscriptChecker';
import {
  CHECKER_JOURNALS,
  checkerJournal,
} from '@/system/fixtures/journal-config/manuscript-checker-journals';

const MANUSCRIPT = path.resolve(
  __dirname,
  '../../fixtures/files/manuscript.docx',
);

/**
 * A check uploads a manuscript, waits for the external scoring service and
 * renders the results, which takes longer than the suite's 150s default.
 */
const CHECK_TIMEOUT = 300_000;

/** A Scope score is a 0-100 ranking, not a percentage — so only the range is fixed. */
const expectScopeScore = (score: number) => {
  expect(Number.isNaN(score)).toBe(false);
  expect(score).toBeGreaterThanOrEqual(0);
  expect(score).toBeLessThanOrEqual(100);
};

test.describe('Manuscript checker - batch0 journals', () => {
  for (const journal of CHECKER_JOURNALS) {
    test(`should return a Scope score for ${journal.title}`, async ({
      pageManager,
    }) => {
      test.setTimeout(CHECK_TIMEOUT);
      const checker = pageManager.manuscriptChecker;

      await checker.navigateToJournal(journal.code);

      // The journal in the URL is pre-filled into the first slot.
      expect(await checker.getSlotJournalTitles()).toEqual([journal.title]);

      await checker.uploadManuscript(MANUSCRIPT);
      await expect(checker.attachedManuscriptName).toHaveText(
        path.basename(MANUSCRIPT),
      );

      await checker.selectManuscriptType(
        journal.title,
        journal.manuscriptType,
      );
      await expect(checker.getSelectedManuscriptType(journal.title)).toHaveText(
        journal.manuscriptType,
      );

      await checker.selectAssessmentArea(ManuscriptChecker.AREAS.SCOPE);
      await checker.runCheck();

      expect(await checker.getResultJournalTitles()).toEqual([journal.title]);
      expectScopeScore(await checker.getScopeScore(journal.title));
    });
  }
});

test.describe('Manuscript checker - multiple journals', () => {
  // Three journals in one check — the maximum the page allows.
  const FIRST = checkerJournal('ol');
  const ADDED = [checkerJournal('ja'), checkerJournal('es')];

  test('should score every added journal in one check', async ({
    pageManager,
  }) => {
    test.setTimeout(CHECK_TIMEOUT);
    const checker = pageManager.manuscriptChecker;

    await checker.navigateToJournal(FIRST.code);
    await checker.uploadManuscript(MANUSCRIPT);

    for (const journal of ADDED) {
      await checker.addJournal(journal.title);
    }

    const selected = [FIRST, ...ADDED];
    expect(await checker.getSlotJournalTitles()).toEqual(
      selected.map((journal) => journal.title),
    );

    // At the limit the page stops offering more journals.
    expect(selected).toHaveLength(ManuscriptChecker.MAX_JOURNALS);
    await expect(checker.addJournalButton).toBeHidden();

    for (const journal of selected) {
      await checker.selectManuscriptType(journal.title, journal.manuscriptType);
    }

    await checker.selectAssessmentArea(ManuscriptChecker.AREAS.SCOPE);
    await checker.runCheck();

    expect(await checker.getResultJournalTitles()).toEqual(
      selected.map((journal) => journal.title),
    );
    for (const journal of selected) {
      expectScopeScore(await checker.getScopeScore(journal.title));
    }
  });
});
