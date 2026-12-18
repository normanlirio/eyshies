import path from 'path';
import { expect } from '@playwright/test';
import { test } from '@/system/fixtures/types/interfaces';
import ManuscriptChecker from '@/system/pages/ManuscriptChecker';
import { checkerJournal } from '@/system/fixtures/journal-config/manuscript-checker-journals';

const files = (name: string) =>
  path.resolve(__dirname, '../../fixtures/files', name);

const DOCX = files('manuscript.docx');
const TEX = files('manuscript.tex');
const ZIP = files('manuscript.zip');
const DOCX_ZIP = files('manuscript-docx-package.zip');

const OL = checkerJournal('ol');
const JA = checkerJournal('ja');

/** Uploads trigger AI reading and the check calls an external service. */
const LONG_TIMEOUT = 600_000;

test.describe('Manuscript checker - accepted file types', () => {
  test('should accept and score a TEX manuscript', async ({ pageManager }) => {
    test.setTimeout(LONG_TIMEOUT);
    const checker = pageManager.manuscriptChecker;

    await checker.navigateToJournal(OL.code);
    await checker.uploadManuscript(TEX);
    await expect(checker.attachedManuscriptName).toHaveText('manuscript.tex');

    await checker.selectManuscriptType(OL.title, OL.manuscriptType);
    await checker.selectAssessmentArea(ManuscriptChecker.AREAS.SCOPE);
    await checker.runCheck();

    const score = await checker.getScopeScore(OL.title);
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);
  });

  test('should accept a ZIP manuscript', async ({ pageManager }) => {
    test.setTimeout(LONG_TIMEOUT);
    const checker = pageManager.manuscriptChecker;

    await checker.navigateToJournal(OL.code);
    await checker.uploadManuscript(ZIP);

    await expect(checker.attachedManuscriptName).toHaveText('manuscript.zip');
    await expect(checker.uploadError).toHaveCount(0);
  });

  // The ZIP must hold a real submission package — LaTeX source plus its
  // figures and bibliography. A .docx simply wrapped in a .zip uploads fine
  // but the extractor cannot read it, and the check then fails with "The
  // Scope check could not be completed". That is a bad fixture, not a bug.
  test('should score a ZIP manuscript', async ({ pageManager }) => {
    test.setTimeout(LONG_TIMEOUT);
    const checker = pageManager.manuscriptChecker;

    await checker.navigateToJournal(OL.code);
    await checker.uploadManuscript(ZIP);
    await checker.selectManuscriptType(OL.title, OL.manuscriptType);
    await checker.selectAssessmentArea(ManuscriptChecker.AREAS.SCOPE);
    await checker.runCheck();

    const score = await checker.getScopeScore(OL.title);
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);
  });

  // DEFECT DEF-003: the scoring service only reads LaTeX source out of a ZIP.
  // Measured 2026-10-20 across six zip shapes: a .tex at the root, a .tex
  // alone, and a .tex nested in a folder all score; a .docx wrapped in a zip,
  // a .docx beside its figures, and a PDF in a zip all fail. DOCX is an
  // accepted upload type on its own, so bundling it with figures - the obvious
  // thing to do with a Word manuscript - silently yields no score.
  test.fixme(
    'should score a ZIP containing a DOCX manuscript',
    async ({ pageManager }) => {
      test.setTimeout(LONG_TIMEOUT);
      const checker = pageManager.manuscriptChecker;

      await checker.navigateToJournal(OL.code);
      await checker.uploadManuscript(DOCX_ZIP);
      await checker.selectManuscriptType(OL.title, OL.manuscriptType);
      await checker.selectAssessmentArea(ManuscriptChecker.AREAS.SCOPE);
      await checker.runCheck();

      const score = await checker.getScopeScore(OL.title);
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(100);
    },
  );
});

test.describe('Manuscript checker - continue to submission', () => {
  test('should warn before continuing without a check, naming the first journal', async ({
    pageManager,
  }) => {
    test.setTimeout(LONG_TIMEOUT);
    const checker = pageManager.manuscriptChecker;

    await checker.navigateToJournal(OL.code);
    await checker.uploadManuscript(DOCX);
    await checker.addJournal(JA.title);
    await checker.selectManuscriptType(OL.title, OL.manuscriptType);
    await checker.selectManuscriptType(JA.title, JA.manuscriptType);

    await checker.continueToSubmissionButton.click();

    await expect(checker.modalTitle).toHaveText(
      ManuscriptChecker.MODALS.NOT_CHECKED,
    );
    // There is no journal choice on this path — the page states which journal
    // it will use instead of asking.
    await expect(
      checker.getModalButton('Continue without checking'),
    ).toBeVisible();
  });

  test('should open the first journal when continuing without a check', async ({
    pageManager,
  }) => {
    test.setTimeout(LONG_TIMEOUT);
    const checker = pageManager.manuscriptChecker;

    await checker.navigateToJournal(OL.code);
    await checker.uploadManuscript(DOCX);
    await checker.selectManuscriptType(OL.title, OL.manuscriptType);

    await checker.continueWithoutChecking();

    const url = await checker.waitForSubmissionPage();
    expect(url.searchParams.get('journal')).toBe(`acs-${OL.code}`);
    expect(url.searchParams.get('manuscriptTypeCode')).toBe(OL.manuscriptType);
  });

  test('should open the journal selected on the results card', async ({
    pageManager,
  }) => {
    test.setTimeout(LONG_TIMEOUT);
    const checker = pageManager.manuscriptChecker;

    await checker.navigateToJournal(OL.code);
    await checker.uploadManuscript(DOCX);
    await checker.addJournal(JA.title);
    await checker.selectManuscriptType(OL.title, OL.manuscriptType);
    await checker.selectManuscriptType(JA.title, JA.manuscriptType);
    await checker.selectAssessmentArea(ManuscriptChecker.AREAS.SCOPE);
    await checker.runCheck();

    // The first journal is pre-selected; pick the second one instead.
    await expect(checker.getResultJournalRadio(OL.title)).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await checker.selectResultJournal(JA.title);
    await expect(checker.getResultJournalRadio(JA.title)).toHaveAttribute(
      'aria-checked',
      'true',
    );

    await checker.continueFromResults();

    const url = await checker.waitForSubmissionPage();
    expect(url.searchParams.get('journal')).toBe(`acs-${JA.code}`);
    expect(url.searchParams.get('manuscriptTypeCode')).toBe(JA.manuscriptType);
  });

  // DEFECT: the checker hands the submission form the right journal and
  // `manuscriptTypeCode`, but the form ignores the type — the Manuscript Type
  // dropdown still reads "Select" two minutes later, and the manuscript
  // uploaded in the checker is not carried over either. Confirmed on both
  // continue paths and on a direct visit to the same URL (2026-10-19), so the
  // form never consumes the parameter. Un-skip when the handoff is wired up.
  test.fixme(
    'should prepopulate the submission form from the check',
    async ({ pageManager }) => {
      test.setTimeout(LONG_TIMEOUT);
      const page = pageManager.getPage();
      const checker = pageManager.manuscriptChecker;

      await checker.navigateToJournal(OL.code);
      await checker.uploadManuscript(DOCX);
      await checker.selectManuscriptType(OL.title, OL.manuscriptType);
      await checker.continueWithoutChecking();
      await checker.waitForSubmissionPage();

      // The manuscript type chosen in the checker should already be applied.
      await expect(page.locator('.multiselect-single-label')).toHaveText(
        OL.manuscriptType,
      );
      // And the manuscript uploaded in the checker should already be attached.
      await expect(page.locator('.form-file__name')).toContainText(
        'manuscript.docx',
      );
    },
  );
});
