import { test } from '@/system/fixtures/workflow.fixture';
import { Scholar1Manager } from '@/system/utils/Scholar1Manager';
import { logger } from '@/system/utils/logger.instance';
import { workflowCredentials, workflowJournals } from '@system/helpers/workflow.data';
import {
  describeAccount,
  persistCandidates,
  resolveLiveCandidates,
} from '@system/helpers/workflow.candidates';
import { TIMEOUTS } from '@/system/constants/test-timeouts';
import { LOCKS } from '@/system/constants/test-locks';

const LOG_LABEL = '[workflow-revision]';

// Immediate Major Revision setup — mirrors workflow.reject.ts exactly, per
// journal, swapping only the final decision: "Immediate Major Revision"
// instead of "Immediate Reject & Resubmit". The pre-steps (Assign Executive
// Editor / Make Recommendation gating) are journal-specific and identical to
// reject's, since they're about unlocking the decision table, not about which
// decision gets picked.
const ALL_REVISION_JOURNALS: (keyof typeof workflowJournals)[] = ['am', 'ea', 'es', 'ja', 'jf', 'jo', 'ol', 'se'];

// Run a subset with REVISION_JOURNALS (comma-separated), e.g.
//   REVISION_JOURNALS=am npx playwright test --project=workflow-revision
// Unset runs every wired journal. Same shape as TRANSFER_JOURNALS in
// workflow.transfer.ts, and for the same reason: this stays ONE test driving a
// single Scholar1 session (Scholar1 allows one editor logged in at a time), so
// a subset has to be chosen inside the test rather than by --grep.
//
// These per-journal step sequences commit a real Immediate Major Revision in
// Scholar1, and had never been exercised before 2026-12-11 — validate a new
// one against a single journal before running the whole set.
const journals = (() => {
  const requested = (process.env.REVISION_JOURNALS ?? '')
    .split(',')
    .map((code) => code.trim().toLowerCase())
    .filter(Boolean);

  if (!requested.length) return ALL_REVISION_JOURNALS;

  // Fail loudly on a typo or an unwired journal — silently running nothing
  // would look like a pass.
  const unwired = requested.filter(
    (code) => !ALL_REVISION_JOURNALS.includes(code as keyof typeof workflowJournals),
  );
  if (unwired.length) {
    throw new Error(
      `REVISION_JOURNALS="${process.env.REVISION_JOURNALS}": no revision step wired for "${unwired.join(', ')}". ` +
        `Wired journals: ${ALL_REVISION_JOURNALS.join(', ')}.`,
    );
  }

  return ALL_REVISION_JOURNALS.filter((code) => requested.includes(code));
})();

type RevisionFn = (s1: Scholar1Manager, label: string) => Promise<void>;

/**
 * Picks the "Immediate Major Revision" row, and FAILS if the row was not there.
 *
 * clickMajorRevision() returns false when the decision row is absent — the
 * manuscript is already decisioned, or the preceding recommendation step did
 * not unlock the decision table. Discarding that boolean lets
 * checkOtherReason() and clickCommitDecision() run against a form with nothing
 * selected: Scholar1 accepts the clicks, commits nothing, and the run dies a
 * minute later in verifyRevisionCommitted() with "Rescind button not visible",
 * which points at the commit rather than at the empty form that caused it.
 * Measured on `se` 2026-12-11. Fail where the cause is.
 */
const selectMajorRevision = async (
  s1: Scholar1Manager,
  label: string,
): Promise<void> => {
  if (await s1.mscDetails.clickMajorRevision()) return;

  throw new Error(
    `${label} the "Immediate Major Revision" decision row was not on the ` +
      'Manuscript Information page, so no decision was selected and there was ' +
      'nothing to commit. Either the manuscript is already decisioned or the ' +
      'recommendation step before this one did not unlock the decision table.',
  );
};

const revisionSteps: Record<keyof typeof workflowJournals, RevisionFn> = {
  am: async (s1, label) => {
    if (await s1.mscDetails.isCompleteChecklistPresent()) {
      await s1.mscDetails.clickManuscriptInformation();
    } else {
      await s1.mscDetails.makeAndSubmitImmediateRejectOL();
    }
    await selectMajorRevision(s1, label);
    await s1.mscDetails.checkOtherReason();
    await s1.mscDetails.clickCommitDecision();
  },
  ea: async (s1, label) => {
    await selectMajorRevision(s1, label);
    await s1.mscDetails.checkOtherReason();
    await s1.mscDetails.clickCommitDecision();
  },
  es: async (s1, label) => {
    await selectMajorRevision(s1, label);
    await s1.mscDetails.checkOtherReason();
    await s1.mscDetails.clickCommitDecision();
  },
  ja: async (s1) => {
    await s1.mscDetails.clickEICImmediateDecision();
    await s1.mscDetails.clickImmediateMajorRevisionEIC();
    await s1.mscDetails.checkOtherReason();
    await s1.mscDetails.clickCommitDecisionEIC();
  },
  jf: async (s1, label) => {
    const hasChecklist = await s1.mscDetails.isCompleteChecklistPresent();
    if (!hasChecklist) {
      await s1.mscDetails.clickAssignExecutiveEditor();
      await s1.mscDetails.selectAndAssignExecutiveEditor();
      await s1.mscDetails.selectAndAssignExecutiveEditor();
      await s1.mscDetails.clickManuscriptInformation();
      await s1.mscDetails.clickImmediateReject();
      await s1.mscDetails.clickSubmit();
    }
    await s1.mscDetails.clickManuscriptInformation();
    await selectMajorRevision(s1, label);
    await s1.mscDetails.checkOtherReason();
    await s1.mscDetails.clickCommitDecision();
  },
  jo: async (s1, label) => {
    await selectMajorRevision(s1, label);
    await s1.mscDetails.checkOtherReason();
    await s1.mscDetails.clickCommitDecision();
  },
  ol: async (s1, label) => {
    await s1.mscDetails.makeAndSubmitImmediateRejectOL();
    await selectMajorRevision(s1, label);
    await s1.mscDetails.checkOtherReason();
    await s1.mscDetails.clickCommitDecision();
  },
  se: async (s1, label) => {
    await s1.mscDetails.makeAndSubmitImmediateRejectSE();
    await selectMajorRevision(s1, label);
    await s1.mscDetails.checkOtherReason();
    await s1.mscDetails.clickCommitDecision();
  },
};

test('major revision for all journals', { lock: LOCKS.SCHOLAR1_EDITOR }, async ({ pageManager, browser, baseURL }) => {
  test.setTimeout(TIMEOUTS.WORKFLOW_REJECT);
  // Scan live, then record what we resolved so workflow-revision-dashboard verifies
  // the manuscript this job actually processed — see workflow.candidates.ts.
  const candidates = await resolveLiveCandidates(browser, baseURL!, journals, 'revision', LOG_LABEL);
  persistCandidates(candidates, 'revision');
  // pageManager.scholar1 (not a bare `new Scholar1Manager()`) so the
  // _scholar1Lifecycle auto-fixture in workflow.fixture.ts captures video +
  // a failure screenshot — same pattern the *-workflows.spec.ts files already
  // use. workflow.reject.ts is untouched; this only applies to revision.
  const s1 = pageManager.scholar1;

  // Scholar1 allows a single editor login at a time, so open + sign in ONCE and
  // drive every journal through the same session — instead of open→login→close
  // per journal (8 logins per run). goHome() resets to journal selection between
  // journals; the browser is closed once in the finally below.
  await s1.open({ loadStoredAuth: false });
  try {
    await s1.login.signIn(workflowCredentials.email, workflowCredentials.password);

    for (const [index, journal] of journals.entries()) {
      const label = `[${index + 1}/${journals.length}] [${journal}]`;
      const mscId = candidates[journal]?.mscId;
      if (!mscId) {
        logger.warn(`${LOG_LABEL} ${label} no manuscript under consideration, skipping`);
        continue;
      }

      // Return to journal selection before each journal — works from the post-login
      // landing, a committed detail page, or a prior skip, so every iteration starts
      // from the same known state.
      await s1.dashboard.goHome();
      logger.warn(
        `${LOG_LABEL} ${label} processing mscId=${mscId} ` +
          `(owned by ${describeAccount(candidates[journal].account)})`,
      );
      await s1.dashboard.selectJournal(workflowJournals[journal]);
      await s1.adminDashboard.searchManuscript(mscId);
      await s1.searchResults.viewDetails();

      // Skip a manuscript that's already been decisioned. The live scan should
      // only surface "Under Consideration" cards, but a Playwright retry re-runs
      // this whole loop and can re-resolve one this attempt already revised — and
      // a decisioned manuscript has no decision entry point left, which would fail
      // the retry on the wrong journal. A committed decision shows a Rescind
      // button on the details page.
      if (await s1.mscDetails.hasCommittedDecision()) {
        logger.warn(`${LOG_LABEL} ${label} already decisioned — skipping`);
        continue;
      }

      await revisionSteps[journal](s1, label);

      await s1.mscDetails.verifyRevisionCommitted();
      logger.warn(`${LOG_LABEL} ${label} revision committed`);
    }
  } finally {
    await s1.close();
  }
});
