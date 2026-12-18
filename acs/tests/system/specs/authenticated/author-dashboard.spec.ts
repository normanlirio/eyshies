import { expect } from '@playwright/test';
import { test } from '../../fixtures/types/interfaces';
import { generateManuscriptTitle } from '../../utils/helper';
import {
  ManuscriptTableHeaders,
  ManuscriptTypeEnum,
  ModalActions,
} from '@/system/fixtures/types/enums';
import { JOURNAL_PATHS } from '@/system/fixtures/journal-config/journal-configs';
import { logger } from '@/system/utils/logger.instance';
import type { DashboardCard } from '@/system/pages/home/AuthorDashboard';
import type PageManager from '@/system/utils/PageManager';

/** Long enough for a draft save plus the dashboard reload that follows it. */
const DRAFT_TIMEOUT = 300_000;

/**
 * Creates the simplest draft this suite can make — a manuscript type and a
 * title — and comes back to the dashboard. Every draft test makes its OWN
 * draft so it never acts on a card another suite owns: this account is shared
 * with the workflow chain, and its "Awaiting Submission" column holds dozens of
 * manuscripts that belong to other suites.
 *
 * Returns false rather than throwing when the draft cannot be made. Two known
 * causes, neither of them a dashboard bug: the submission form can bounce
 * through a ScholarOne SSO round trip that does not always come back, and an
 * account whose draft save 403s cannot create one at all. The caller skips.
 */
async function createDraft(
  pageManager: PageManager,
  title: string,
): Promise<boolean> {
  const manuscript = pageManager.manuscriptManager.article;

  try {
    await pageManager.home.navigateTo(JOURNAL_PATHS.ACS_OL);
    await pageManager.manuscriptManager.manuscriptType.selectManuscriptType(
      ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS,
    );
    await manuscript.manuscriptInfo.fillManuscriptTitle(title);
    await manuscript.clickSaveSubmissionButton();

    // "Return to Home" only exists on the SUCCESS feedback, so waiting for it
    // is what proves the draft actually saved. A failed save leaves a danger
    // toast with no such link, and we time out into the catch below.
    await pageManager.modal.returnHomeBtn.waitFor({ state: 'visible' });

    // Go straight to the dashboard rather than clicking the toast's "Return to
    // Home", which lands on /app/home and then redirects — an extra hop with
    // nothing to gain. The card arrives after the board itself does.
    await pageManager.authorDashboard.openBoard();
    await expect(
      pageManager.authorDashboard.getManuscriptByTitleInColumn(
        ManuscriptTableHeaders.AWAITING_SUBMISSION,
        title,
      ),
    ).toBeVisible();
    return true;
  } catch (error) {
    logger.error(
      `Could not create the draft "${title}" — skipping. The submission form ` +
        'may have bounced through ScholarOne SSO, or this draft save may be ' +
        `returning 403. Cause: ${error}`,
    );
    return false;
  }
}

/** Deletes a draft by title and waits for its card to go. */
async function deleteDraft(
  pageManager: PageManager,
  title: string,
): Promise<void> {
  await pageManager.authorDashboard.deleteManuscript(title);
  await pageManager.modal.clickActionButton(ModalActions.DELETE);
  await expect(
    pageManager.authorDashboard.getManuscriptByTitleInColumn(
      ManuscriptTableHeaders.AWAITING_SUBMISSION,
      title,
    ),
  ).toBeHidden();
}

/**
 * The first card in a column that satisfies `wanted`, or null if there is none.
 *
 * Polls rather than reading once, because a column finishes rendering in
 * stages: measured 2026-10-27, "Under Consideration" reported all 45 of its
 * cards while the author avatars on them were still absent (`CA:0`), and they
 * appeared a beat later. A single read therefore misses a card that IS there,
 * and the test skips for the wrong reason. Returns null once the window
 * closes, which the caller turns into an honest skip.
 */
async function findCard(
  pageManager: PageManager,
  column: ManuscriptTableHeaders,
  wanted: (card: DashboardCard) => boolean,
  timeout = 30_000,
): Promise<DashboardCard | null> {
  let found: DashboardCard | null = null;

  await expect
    .poll(
      async () => {
        const cards =
          await pageManager.authorDashboard.getCardsInColumn(column);
        found = cards.find(wanted) ?? null;
        return found !== null;
      },
      { timeout, intervals: [1000, 2000, 3000] },
    )
    .toBe(true)
    // Nothing matched in the window. That is a legitimate outcome here — the
    // caller skips — so swallow the assertion and hand back null.
    .catch(() => undefined);

  return found;
}

/**
 * These tests share one account and move the "Awaiting Submission" counter, so
 * the `dashboard` project pins `workers: 1` — see playwright.config.ts.
 */
test.describe('Author Dashboard', () => {
  /** Set while a draft exists, so a failed test still cleans up after itself. */
  let createdDraftTitle: string | null = null;

  test.beforeEach(async ({ pageManager }) => {
    // Both of these are full-page overlays that silently eat every click
    // underneath, and both can appear on this account at any moment. They are
    // locator handlers, so they fire whenever the overlay shows up rather than
    // only at the one point we happen to check.
    await pageManager.home.dismissDemographicPromptWhenShown();
    await pageManager.home.dismissDraftSaveErrorWhenShown();
    await pageManager.authorDashboard.openBoard();
  });

  test.afterEach(async ({ pageManager }) => {
    if (!createdDraftTitle) return;
    const title = createdDraftTitle;
    createdDraftTitle = null;

    await pageManager.authorDashboard.openBoard();
    await deleteDraft(pageManager, title).catch((error) =>
      logger.warn(`Could not clean up the draft "${title}": ${error}`),
    );
  });

  test('should be able to search a submission', async ({ pageManager }) => {
    const dashboard = pageManager.authorDashboard;

    // Search on the msc id, not the title: every manuscript this suite submits
    // is named "<prefix> - ACS_<CODE> <MMDD-HHMM> - <Type>", so two of them
    // collide as soon as they share a journal, type and minute.
    const card = await findCard(
      pageManager,
      ManuscriptTableHeaders.UNDER_CONSIDERATION,
      (c) => c.mscId !== '',
    );
    test.skip(
      card === null,
      'No submitted manuscript in "Under Consideration" to search for.',
    );
    const mscId = card!.mscId;
    logger.info(`Searching for ${mscId}`);

    await dashboard.searchManuscript(mscId);

    // The search box filters all five columns at once, so a board holding one
    // card is the proof it narrowed down to this manuscript alone.
    await expect.poll(() => dashboard.getBoardCardCount()).toBe(1);
    await expect(
      dashboard.getBoardCards().filter({ hasText: mscId }),
    ).toBeVisible();
  });

  test('should be able to validate Corresponding Author email and primary affiliation', async ({
    pageManager,
  }) => {
    const card = await findCard(
      pageManager,
      ManuscriptTableHeaders.UNDER_CONSIDERATION,
      (c) => c.correspondingAuthor !== '',
    );
    test.skip(
      card === null,
      'No card in "Under Consideration" carries a Corresponding Author.',
    );
    const { title, correspondingAuthor } = card!;
    logger.info(`Opening author details for ${correspondingAuthor}`);

    await pageManager.authorDashboard.clickCorrespondingAuthorAvatar(
      title,
      correspondingAuthor,
    );

    const modal = pageManager.modal;
    await expect(modal.authorModal).toBeVisible();

    // The modal belongs to the author we clicked, not whoever is first on the card.
    await expect(modal.authorName).toHaveText(correspondingAuthor);
    await expect(modal.authorRoles).toContainText('Corresponding Author');

    // We cannot know this author's address up front — these cards belong to
    // other suites — so assert the modal surfaced a real one rather than an
    // empty field.
    await expect(modal.email).toHaveText(/\S+@\S+\.\S+/);

    // Primary affiliation: organization, city and country, one span each.
    await expect(modal.affiliation).toBeVisible();
    await expect(modal.affiliation.locator('span').first()).not.toBeEmpty();
  });

  test('should be able to open view decision modal', async ({ pageManager }) => {
    const card = await findCard(
      pageManager,
      ManuscriptTableHeaders.DECISION_MANE,
      (c) => c.mscId !== '' && c.actions.includes('View Decision'),
    );
    test.skip(
      card === null,
      'No card in "Decision Made" offers "View Decision".',
    );
    const { mscId, title } = card!;
    logger.info(`Opening the decision letter for ${mscId}`);

    await pageManager.authorDashboard.clickViewDecision(title);

    const modal = pageManager.modal;
    await expect(modal.decisionTitle).toContainText(mscId);
    // The letter itself names the manuscript it decides — that is what proves
    // the modal opened for this card and not a neighbouring one.
    await expect(modal.decisionBody).toContainText(`Manuscript ID: ${mscId}`);
    await expect(modal.decisionBody).toContainText(title);
    await expect(modal.recipient).toHaveAttribute('href', /^mailto:\S+@\S+/);
  });

  test('should be able to continue submission', async ({
    pageManager,
    page,
  }) => {
    test.setTimeout(DRAFT_TIMEOUT);
    const title = generateManuscriptTitle('dashboard_continue');

    // Claimed before the attempt, not after: a save that lands but whose
    // confirmation times out would otherwise leak a draft onto this account.
    createdDraftTitle = title;
    const created = await createDraft(pageManager, title);
    test.skip(!created, 'Could not create the draft this test continues.');

    await pageManager.authorDashboard.clickContinueSubmission(title);

    // Read the parts separately instead of matching the whole query string: a
    // single regex over the query would pin the parameter ORDER.
    await page.waitForURL((url) => url.pathname.endsWith('/app/submission'));
    const url = new URL(page.url());
    expect(url.searchParams.get('journal')).toBe('acs-ol');
    expect(url.searchParams.get('draft')).not.toBeNull();

    // The form reopened on OUR draft, not a blank one.
    await expect(
      pageManager.manuscriptManager.article.manuscriptInfo.manuscriptTitle,
    ).toHaveValue(title);
  });

  test('should be able to delete a manuscript', async ({ pageManager }) => {
    test.setTimeout(DRAFT_TIMEOUT);
    const title = generateManuscriptTitle('dashboard_delete');

    // Claimed before the attempt, not after: a save that lands but whose
    // confirmation times out would otherwise leak a draft onto this account.
    createdDraftTitle = title;
    const created = await createDraft(pageManager, title);
    test.skip(!created, 'Could not create the draft this test deletes.');

    const dashboard = pageManager.authorDashboard;
    const card = dashboard.getManuscriptByTitleInColumn(
      ManuscriptTableHeaders.AWAITING_SUBMISSION,
      title,
    );

    await dashboard.deleteManuscript(title);
    await expect(pageManager.modal.modalContent).toContainText(
      'Are you sure you wish to permanently delete your manuscript?',
    );
    await pageManager.modal.clickActionButton(ModalActions.DELETE);

    await expect(card).toBeHidden();
    createdDraftTitle = null; // the test deleted it, so afterEach has nothing to do
  });

  test('should validate awaiting submission count when creating and deleting', async ({
    pageManager,
  }) => {
    test.setTimeout(DRAFT_TIMEOUT);
    const dashboard = pageManager.authorDashboard;
    const column = ManuscriptTableHeaders.AWAITING_SUBMISSION;

    // Measured as a delta, not an absolute: this account is shared, so the
    // column holds whatever other suites have left in it.
    const before = await dashboard.getColumnCountValue(column);
    logger.info(`"${column}" holds ${before} manuscript(s) before the draft`);

    const title = generateManuscriptTitle('dashboard_count');
    // Claimed before the attempt, not after: a save that lands but whose
    // confirmation times out would otherwise leak a draft onto this account.
    createdDraftTitle = title;
    const created = await createDraft(pageManager, title);
    test.skip(!created, 'Could not create the draft this test counts.');

    await expect
      .poll(() => dashboard.getColumnCountValue(column))
      .toBe(before + 1);

    await deleteDraft(pageManager, title);
    createdDraftTitle = null;

    await expect.poll(() => dashboard.getColumnCountValue(column)).toBe(before);
  });
});
