import { expect, type Browser } from '@playwright/test';
import { test } from '@/system/fixtures/workflow.fixture';
import {
  workflowCredentials,
  workflowJournals,
  resolveWorkflowMscOrNull,
  logMscIdsInUse,
  WORKFLOW_ACCOUNT_AUTH,
  WORKFLOW_ACCOUNT_CREDENTIALS,
  type WorkflowAccount,
} from './workflow.data';
import type { WorkflowSlot } from '@/system/fixtures/journal-config/workflow-submission-config';
import { WORKFLOW_RETRY, WORKFLOW_COLUMNS, TITLE_MARKERS } from './workflow.config';
import { APP_PATHS } from '@/system/fixtures/journal-config/journal-configs';
import { logger } from '@/system/utils/logger.instance';
import { OSANO_HEADERS } from '@/system/constants/browser-options';
import { TIMEOUTS } from '@/system/constants/test-timeouts';
import PageManager from '@/system/utils/PageManager';
import type { Page } from '@playwright/test';
import AuthorDashboard from '@/system/pages/home/AuthorDashboard';
import Login from '@/system/pages/auth/Login';
import { MSCDetails } from '@/system/pages/scholar1/MSCDetails';
import { ManuscriptTableHeaders } from '@/system/fixtures/types/enums';

// A manuscript can pick up several markers independently and in any order, so a
// title can carry them stacked ("... - Article - Revision test - For transfer").
// The manuscript type is the last " - " segment once every trailing marker is
// stripped. The list lives in workflow.config.ts (TITLE_MARKERS) rather than
// here precisely so a newly-added marker cannot be missed — when "- For
// transfer" was added on 2026-10-05 and this list was not updated, every
// ingestion verify read the type as "For transfer".
export function submissionTypeFromTitle(title: string): string {
  let base = title;
  let strippedAny = true;
  while (strippedAny) {
    strippedAny = false;
    for (const marker of TITLE_MARKERS) {
      if (base.endsWith(marker)) {
        base = base.slice(0, -marker.length);
        strippedAny = true;
      }
    }
  }
  return base.split(' - ').pop() ?? '';
}

// Dump the loaded msc-ids to the CI console once per process (the dashboard specs
// have no shared beforeAll). Guarded so it prints a single time, not per journal.
let loggedMscIds = false;
function logMscIdsOnce(label: string) {
  if (loggedMscIds) return;
  loggedMscIds = true;
  logMscIdsInUse(label);
}

// Try to reach the dashboard with the (possibly saved) session. When not
// authenticated the app bounces to SSO, which interrupts the goto — we treat
// that (or landing anywhere other than the dashboard) as "needs login" and
// sign in with the account's credentials.
async function ensureSignedIn(page: Page, account: WorkflowAccount) {
  try {
    await page.goto(APP_PATHS.DASHBOARD);
  } catch {
    // Interrupted by the SSO redirect — expected when the session is missing.
  }
  if (page.url().includes('/dashboard')) return;

  const { acsID, pw } = WORKFLOW_ACCOUNT_CREDENTIALS[account];
  logger.warn(
    `[workflow] storage state for ${account} not signed in — logging in as ${acsID}`,
  );
  await page.goto(APP_PATHS.LOGIN);
  await new Login(page).login(acsID, pw);
  await page.waitForURL((url) => url.href.includes('/dashboard'), {
    timeout: 60000,
  });
}

// An msc id is only visible on the dashboard of the account that owns it. Open a
// fresh context from that account's saved storage state (with a login fallback).
export async function openAuthorDashboardAs(
  browser: Browser,
  baseURL: string,
  account: WorkflowAccount,
) {
  const context = await browser.newContext({
    storageState: WORKFLOW_ACCOUNT_AUTH[account],
    baseURL,
    // `use.extraHTTPHeaders` doesn't reach a context created here — without these the
    // Osano consent banner can cover the dashboard.
    extraHTTPHeaders: OSANO_HEADERS,
  });
  const page = await context.newPage();
  await ensureSignedIn(page, account);
  return { context, page, dashboard: new AuthorDashboard(page) };
}

// Resolve a journal's msc id for a slot, or skip the current test when there
// isn't one. workflow-setup seeds these ids; a journal it never captured one for
// (its "Under Consideration" scan came up empty this run) has nothing to act on,
// so the step skips rather than throwing and failing the whole job. Callers get a
// guaranteed-non-null value back.
function resolveOrSkip(
  journal: keyof typeof workflowJournals,
  slot: WorkflowSlot,
): { mscId: string; title: string; account: WorkflowAccount } {
  const resolved = resolveWorkflowMscOrNull(journal, slot);
  test.skip(
    !resolved,
    `[workflow] [${journal}] no ${slot} mscId in msc-ids.json — nothing to process`,
  );
  return resolved!;
}

export async function stepUnsubmit(
  pageManager: PageManager,
  journal: keyof typeof workflowJournals,
) {
  const { mscId, account } = resolveOrSkip(journal, 'unsubmit');
  logger.info(
    `[workflow] [${journal}] unsubmitting mscId=${mscId} (from msc-ids ${account} entry) via Scholar1 admin`,
  );
  await pageManager.scholar1.open();
  await pageManager.scholar1.login.signIn(
    workflowCredentials.email,
    workflowCredentials.password,
  );
  await pageManager.scholar1.dashboard.selectJournal(workflowJournals[journal]);
  await pageManager.scholar1.adminDashboard.searchManuscript(mscId);
  await pageManager.scholar1.searchResults.viewDetails();
  await pageManager.scholar1.mscDetails.clickManuscriptFiles();
  await pageManager.scholar1.mscDetails.unsubmit(mscId);
  await pageManager.scholar1.mscDetails.saveAndSend();
  await pageManager.scholar1.mscDetails.verifyUnsubmitted();
}

// Every journal's "immediate reject & resubmit" step is the same: open Scholar1,
// sign in, select the journal, find the manuscript, open its details, then commit
// the reject. Only the middle bit — how you reach and pick the "Immediate Reject
// & Resubmit" decision — differs per journal, so that's the `chooseReject`
// callback. JA commits via the EIC panel (`eicCommit`); everyone else uses the
// standard Commit Decision.
async function stepRejectAndResubmit(
  pageManager: PageManager,
  journal: keyof typeof workflowJournals,
  chooseReject: (mscDetails: MSCDetails) => Promise<void>,
  opts: { eicCommit?: boolean } = {},
) {
  const { mscId, account } = resolveOrSkip(journal, 'reject');
  logger.info(
    `[workflow] [${journal}] rejecting mscId=${mscId} (from msc-ids ${account} entry) via Scholar1 admin`,
  );
  const s1 = pageManager.scholar1;
  await s1.open();
  await s1.login.signIn(workflowCredentials.email, workflowCredentials.password);
  await s1.dashboard.selectJournal(workflowJournals[journal]);
  await s1.adminDashboard.searchManuscript(mscId);
  await s1.searchResults.viewDetails();

  await chooseReject(s1.mscDetails);
  await s1.mscDetails.checkOtherReason();
  if (opts.eicCommit) {
    await s1.mscDetails.clickCommitDecisionEIC();
  } else {
    await s1.mscDetails.clickCommitDecision();
  }
  await s1.mscDetails.verifyRejectCommitted();
}

export const stepEICRejectAndResubmit = (
  pageManager: PageManager,
  journal: keyof typeof workflowJournals,
) =>
  stepRejectAndResubmit(pageManager, journal, async (m) => {
    await m.clickImmediateRejectAndResubmit();
  });

export const stepJAImmediateRejectAndResubmit = (
  pageManager: PageManager,
  journal: keyof typeof workflowJournals,
) =>
  stepRejectAndResubmit(
    pageManager,
    journal,
    async (m) => {
      await m.clickEICImmediateDecision();
      await m.clickImmediateRejectAndResubmitEIC();
    },
    { eicCommit: true },
  );

export const stepSEImmediateRejectAndResubmit = (
  pageManager: PageManager,
  journal: keyof typeof workflowJournals,
) =>
  stepRejectAndResubmit(pageManager, journal, async (m) => {
    await m.makeAndSubmitImmediateRejectSE();
    await m.clickImmediateRejectAndResubmit();
  });

export const stepOLImmediateRejectAndResubmit = (
  pageManager: PageManager,
  journal: keyof typeof workflowJournals,
) =>
  stepRejectAndResubmit(pageManager, journal, async (m) => {
    await m.makeAndSubmitImmediateRejectOL();
    await m.clickImmediateRejectAndResubmit();
  });

export const stepAMImmediateRejectAndResubmit = (
  pageManager: PageManager,
  journal: keyof typeof workflowJournals,
) =>
  stepRejectAndResubmit(pageManager, journal, async (m) => {
    // If the Complete Checklist tab is present, Assign Executive Editor and Make
    // Recommendation are already done — skip them and go to Manuscript Information.
    if (await m.isCompleteChecklistPresent()) {
      await m.clickManuscriptInformation();
    } else {
      await m.makeAndSubmitImmediateRejectOL();
    }
    await m.clickImmediateRejectAndResubmit();
  });

export const stepJFImmediateRejectAndResubmit = (
  pageManager: PageManager,
  journal: keyof typeof workflowJournals,
) =>
  stepRejectAndResubmit(pageManager, journal, async (m) => {
    if (!(await m.isCompleteChecklistPresent())) {
      await m.clickAssignExecutiveEditor();
      // FIXME(workflow-jf): selectAndAssignExecutiveEditor() below, and
      // clickManuscriptInformation() (both inside this branch and again
      // unconditionally after it), each run twice when there's no checklist.
      // Preserved verbatim from the original stepJF during this dedup — the
      // second calls look unintended but changing S1 interaction needs a live
      // JF workflow run to confirm. Verify, then drop the duplicates.
      await m.selectAndAssignExecutiveEditor();
      await m.selectAndAssignExecutiveEditor();
      await m.clickManuscriptInformation();
    }
    await m.clickManuscriptInformation();
    await m.clickImmediateRejectAndResubmit();
  });

// An msc id belongs to exactly one author account in msc-ids.json, and after
// unsubmit/reject the card only ever surfaces on that account's dashboard — so
// the owning account (from resolveWorkflowMsc) is the only one we check.
async function verifyCardInColumn(
  browser: Browser,
  baseURL: string,
  journal: string,
  account: WorkflowAccount,
  column: string,
  identifier: string,
  retry = WORKFLOW_RETRY,
) {
  const { context, page, dashboard } = await openAuthorDashboardAs(
    browser,
    baseURL,
    account,
  );

  try {
    for (let attempt = 1; attempt <= retry.maxRetries; attempt++) {
      logger.warn(
        `[workflow] [${journal}] attempt ${attempt}: checking "${column}" using ${account} storageState`,
      );
      await page.goto(APP_PATHS.DASHBOARD);
      await dashboard.waitForColumnVisible(column);
      // The board renders in stages: a column paints (and reports its header
      // count) BEFORE its cards are in the DOM, and `isVisible()` is a
      // point-in-time read that does not wait. On the shared accounts these
      // columns hold hundreds of cards, so a read taken the moment the column
      // appears can miss a card that is genuinely there — and because every
      // attempt reads at the same point in the render, retrying does not help.
      // Wait for the column to reach its own card count, then give the card a
      // short auto-waiting check; the retry loop covers anything slower.
      await dashboard.waitForColumnCards(column);

      const card = dashboard.getManuscriptByTitleInColumn(column, identifier);
      const found = await card
        .waitFor({ state: 'visible', timeout: TIMEOUTS.SECTION_VISIBILITY })
        .then(() => true)
        .catch(() => false);
      if (found) {
        logger.info(
          `[attempt ${attempt}] [${journal}] "${identifier}" found in "${column}" as ${account}`,
        );
        await expect(card).toBeVisible();
        return;
      }

      logger.warn(
        `[attempt ${attempt}/${retry.maxRetries}] [${journal}] "${identifier}" not in "${column}" on ${account} — retrying in ${retry.delayMs / 1000}s`,
      );
      if (attempt < retry.maxRetries) {
        await page.waitForTimeout(retry.delayMs);
      }
    }

    throw new Error(
      `[${journal}] "${identifier}" not in "${column}" on ${account} after ${retry.maxRetries} attempts`,
    );
  } finally {
    await context.close();
  }
}

export async function stepVerifyAwaitingSubmission(
  browser: Browser,
  baseURL: string,
  journal: keyof typeof workflowJournals,
  retry = WORKFLOW_RETRY,
) {
  logMscIdsOnce('workflow-unsubmit-dashboard');
  const { mscId, title, account } = resolveOrSkip(journal, 'unsubmit');
  logger.warn(
    `[workflow-unsubmit-dashboard] [${journal}] verifying "Awaiting Submission" for mscId=${mscId} title="${title}" on ${account}`,
  );
  await verifyCardInColumn(
    browser,
    baseURL,
    journal,
    account,
    WORKFLOW_COLUMNS.awaitingSubmission,
    title,
    retry,
  );
}

// Verify a decisioned manuscript (reject or revision) shows in "Decision Made"
// on its owning account. Reject and revision differ only by which slot's mscId
// they read and the log prefix.
async function stepVerifyDecisionMadeForSlot(
  browser: Browser,
  baseURL: string,
  journal: keyof typeof workflowJournals,
  slot: WorkflowSlot,
  logPrefix: string,
  retry = WORKFLOW_RETRY,
) {
  const { mscId, account } = resolveOrSkip(journal, slot);
  logger.info(
    `${logPrefix} [${journal}] verifying "Decision Made" for mscId=${mscId} on ${account}`,
  );
  await verifyCardInColumn(
    browser,
    baseURL,
    journal,
    account,
    WORKFLOW_COLUMNS.decisionMade,
    mscId,
    retry,
  );
}

export const stepVerifyDecisionMade = (
  browser: Browser,
  baseURL: string,
  journal: keyof typeof workflowJournals,
  retry = WORKFLOW_RETRY,
) =>
  stepVerifyDecisionMadeForSlot(
    browser,
    baseURL,
    journal,
    'reject',
    '[workflow]',
    retry,
  );

// Mirrors stepVerifyDecisionMade but for the revision slot (revisionMscId). A
// major-revision decision lands in "Decision Made" like a reject does.
// resolveWorkflowMsc reads revisionMscId from msc-ids.json — by the time this
// runs (workflow-revision-dashboard, after workflow-revision), that field has
// been overwritten with the manuscript workflow.revision.ts actually processed
// (see persistCandidates in workflow.candidates.ts), not workflow-setup's guess.
export const stepVerifyRevisionDecisionMade = (
  browser: Browser,
  baseURL: string,
  journal: keyof typeof workflowJournals,
  retry = WORKFLOW_RETRY,
) =>
  stepVerifyDecisionMadeForSlot(
    browser,
    baseURL,
    journal,
    'revision',
    '[workflow-revision]',
    retry,
  );

// Assert a re-ingested manuscript's editorial-review page matches its dashboard
// card. Shared by the resubmission- and revision-ingestion asserts so both stay
// identical.
async function assertReingested(
  pageManager: PageManager,
  column: ManuscriptTableHeaders,
  title: string,
) {
  await expect(
    pageManager.authorDashboard.getManuscriptByTitleInColumn(column, title),
  ).toBeVisible();
  await pageManager.authorDashboard.clickManuscriptUntilEnabled(column, title);
  await expect(pageManager.editorialReview.mscTitle).toHaveText(title);
  await expect(pageManager.editorialReview.submissionType).toHaveText(
    submissionTypeFromTitle(title),
  );
  expect(await pageManager.editorialReview.getSubmittingAgent()).toBe(
    'Automation QA',
  );
}

// The title to verify on this dashboard, or null when this account doesn't hold
// it. An exact match when the caller knows what was submitted; otherwise the
// marker search, which is all the revision path can offer.
async function findReingestedTitle(
  dashboard: PageManager['authorDashboard'],
  column: ManuscriptTableHeaders,
  code: string,
  marker: string,
  expectedTitle?: string,
): Promise<string | null> {
  if (expectedTitle) {
    return (await dashboard.hasExactTitleInColumn(column, expectedTitle))
      ? expectedTitle
      : null;
  }
  return dashboard.getResubmittedManuscriptTitle(code, column, marker);
}

// Verify S1 re-ingested a resubmitted/revised manuscript, checking BOTH author
// accounts. The setup (workflow-resubmissions / workflow-revision-submissions)
// resubmits/revises one manuscript per journal on whichever account still had a
// card to act on — account3 (the current session) OR account2 — because by the
// time those setups run, unsubmit/reject have already drained account3's
// "Under Consideration" for most journals, leaving the card on account2. The
// resubmitted card carries a NEW msc id, so it's found BY TITLE. Looks on
// account3 first, then falls back to account2, and only fails if neither owns
// it. Shared by resubmission-, revision- and transfer-ingestion.
//
// Pass `expectedTitle` whenever the setup recorded the title it submitted
// (transferred.json / resubmitted.json both do). Without it the lookup falls
// back to the MARKER, which matches any card carrying the suffix — i.e. every
// manuscript the journal has ever had through this flow — so the verify passes
// on a previous run's work and reports nothing about this one. See the
// 2026-11-18 entry: a transfer verify went green against a nine-day-old card.
// revision-ingestion has no such record (the revision gets a new id and nothing
// writes its title), so it still uses the marker, deliberately.
export async function verifyReingestedManuscript(
  pageManager: PageManager,
  browser: Browser,
  column: ManuscriptTableHeaders,
  code: string,
  label: string,
  marker: string,
  expectedTitle?: string,
) {
  // This verify opens the card (clickManuscriptUntilEnabled), so the demographic
  // modal blocks account3 exactly as it does account2 — see the note in
  // WorkflowResubmission; no PageManager gets this handler on its own.
  await pageManager.home.dismissDemographicPromptWhenShown();
  await pageManager.home.navigateTo(APP_PATHS.DASHBOARD);
  await pageManager.authorDashboard.waitForColumnVisible(column);
  const account3Title = await findReingestedTitle(
    pageManager.authorDashboard,
    column,
    code,
    marker,
    expectedTitle,
  );
  if (account3Title) {
    logger.warn(`[reingestion] [${code}] verifying "${account3Title}" (account3)`);
    await assertReingested(pageManager, column, account3Title);
    return;
  }

  // Not on account3 — the card is owned by account2. Open its dashboard in a
  // fresh context (same login-fallback path the workflow steps use).
  const baseURL = new URL(pageManager.getPage().url()).origin;
  const context = await browser.newContext({
    storageState: WORKFLOW_ACCOUNT_AUTH.account2,
    baseURL,
  });
  try {
    const page = await context.newPage();
    await ensureSignedIn(page, 'account2');
    const account2 = new PageManager(page);
    // Same overlay, same handler — see the note above the account3 call.
    await account2.home.dismissDemographicPromptWhenShown();
    await account2.home.navigateTo(APP_PATHS.DASHBOARD);
    await account2.authorDashboard.waitForColumnVisible(column);
    const account2Title = await findReingestedTitle(
      account2.authorDashboard,
      column,
      code,
      marker,
      expectedTitle,
    );
    if (!account2Title) {
      // The manuscript is not where it was expected — say where it actually IS
      // before failing. "Awaiting Submission / Awaiting Corrected Submission"
      // (Scholar1 handed it back to the author) is a completely different
      // problem from "the setup never ran", and a bare "not found" cannot tell
      // them apart: it cost two probe runs to answer on 2026-11-17.
      const elsewhere = [
        ...(await pageManager.authorDashboard.findCardsContaining(marker)).map(
          (card) => ({ ...card, account: 'account3' }),
        ),
        ...(await account2.authorDashboard.findCardsContaining(marker)).map(
          (card) => ({ ...card, account: 'account2' }),
        ),
      ].filter((card) => card.title.includes(`ACS_${code.toUpperCase()}`));

      expect(
        account2Title,
        `No re-ingested "${label}" manuscript found in "${column}" on either account — ` +
          (expectedTitle
            ? `expected the exact title "${expectedTitle}", which the setup recorded as submitted. `
            : '') +
          'Run the setup first.' +
          (elsewhere.length
            ? ` Cards carrying "${marker}" for this journal ARE on the board, elsewhere: ` +
              elsewhere
                .map(
                  (card) =>
                    `${card.account} "${card.title}" in "${card.column}" (${card.status}, ${card.qaId})`,
                )
                .join('; ')
            : ` No card carrying "${marker}" for this journal exists on either dashboard.`),
      ).toBeTruthy();
    }
    logger.warn(`[reingestion] [${code}] verifying "${account2Title}" (account2)`);
    await assertReingested(account2, column, account2Title!);
  } finally {
    await context.close();
  }
}
