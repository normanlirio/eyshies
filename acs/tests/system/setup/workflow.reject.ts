import { test } from '@/system/fixtures/types';
import { Scholar1Manager } from '@/system/utils/Scholar1Manager';
import { logger } from '@/system/utils/logger.instance';
import { workflowCredentials, workflowJournals, getMscRejectId } from '@system/helpers/workflow.data';
import { TIMEOUTS } from '@/system/constants/test-timeouts';
import { LOCKS } from '@/system/constants/test-locks';

const journals: (keyof typeof workflowJournals)[] = ['am', 'ea', 'es', 'ja', 'jf', 'jo', 'ol', 'se'];

type RejectFn = (s1: Scholar1Manager) => Promise<void>;

const rejectSteps: Record<keyof typeof workflowJournals, RejectFn> = {
  am: async (s1) => {
    // If the Complete Checklist tab is present, Assign Executive Editor and Make
    // Recommendation are already done — skip them and go to Manuscript Information.
    if (await s1.mscDetails.isCompleteChecklistPresent()) {
      await s1.mscDetails.clickManuscriptInformation();
    } else {
      await s1.mscDetails.makeAndSubmitImmediateRejectOL();
    }
    await s1.mscDetails.clickImmediateRejectAndResubmit();
    await s1.mscDetails.checkOtherReason();
    await s1.mscDetails.clickCommitDecision();
  },
  ea: async (s1) => {
    await s1.mscDetails.clickImmediateRejectAndResubmit();
    await s1.mscDetails.checkOtherReason();
    await s1.mscDetails.clickCommitDecision();
  },
  es: async (s1) => {
    await s1.mscDetails.clickImmediateRejectAndResubmit();
    await s1.mscDetails.checkOtherReason();
    await s1.mscDetails.clickCommitDecision();
  },
  ja: async (s1) => {
    await s1.mscDetails.clickEICImmediateDecision();
    await s1.mscDetails.clickImmediateRejectAndResubmitEIC();
    await s1.mscDetails.checkOtherReason();
    await s1.mscDetails.clickCommitDecisionEIC();
  },
  jf: async (s1) => {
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
    await s1.mscDetails.clickImmediateRejectAndResubmit();
    await s1.mscDetails.checkOtherReason();
    await s1.mscDetails.clickCommitDecision();
  },
  jo: async (s1) => {
    await s1.mscDetails.clickImmediateRejectAndResubmit();
    await s1.mscDetails.checkOtherReason();
    await s1.mscDetails.clickCommitDecision();
  },
  ol: async (s1) => {
    await s1.mscDetails.makeAndSubmitImmediateRejectOL();
    await s1.mscDetails.clickImmediateRejectAndResubmit();
    await s1.mscDetails.checkOtherReason();
    await s1.mscDetails.clickCommitDecision();
  },
  se: async (s1) => {
    await s1.mscDetails.makeAndSubmitImmediateRejectSE();
    await s1.mscDetails.clickImmediateRejectAndResubmit();
    await s1.mscDetails.checkOtherReason();
    await s1.mscDetails.clickCommitDecision();
  },
};

test('reject and resubmit manuscripts for all journals', { lock: LOCKS.SCHOLAR1_EDITOR }, async () => {
  test.setTimeout(TIMEOUTS.WORKFLOW_REJECT);
  const mscRejectIds = getMscRejectId();
  const s1 = new Scholar1Manager();

  // Scholar1 allows a single editor login at a time, so open the browser and sign
  // in ONCE, then drive every journal through the same session — instead of the
  // old open→login→close per journal (8 logins per run). goHome() resets to journal
  // selection between journals; the browser is closed once in the finally below.
  await s1.open({ loadStoredAuth: false });
  try {
    await s1.login.signIn(workflowCredentials.email, workflowCredentials.password);

    for (const [index, journal] of journals.entries()) {
      // logger.warn (not info) so these lines are visible in CI, where the logger
      // runs at WARN level. The last "processing" line with no matching "committed"
      // line is the journal that failed.
      const label = `[${index + 1}/${journals.length}] [${journal}]`;
      const mscId = mscRejectIds[journal];
      if (!mscId) {
        logger.warn(`[workflow-reject] ${label} no rejectMscId in msc-ids.json, skipping`);
        continue;
      }

      // Return to journal selection before each journal — works from the post-login
      // landing, a committed detail page, or a prior skip, so every iteration starts
      // from the same known state.
      await s1.dashboard.goHome();
      logger.warn(`[workflow-reject] ${label} processing mscId=${mscId}`);
      await s1.dashboard.selectJournal(workflowJournals[journal]);
      await s1.adminDashboard.searchManuscript(mscId);
      await s1.searchResults.viewDetails();

      // Skip journals a previous attempt already rejected. All 8 journals are
      // rejected in this one test, so when a later journal fails Playwright
      // retries from the top — and the earlier, already-rejected manuscripts have
      // no reject entry point left, which would fail the retry on the wrong
      // journal. A committed reject shows a Rescind button on the details page.
      if (await s1.mscDetails.hasCommittedDecision()) {
        logger.warn(`[workflow-reject] ${label} already rejected — skipping`);
        continue;
      }

      await rejectSteps[journal](s1);

      await s1.mscDetails.verifyRejectCommitted();
      logger.warn(`[workflow-reject] ${label} reject committed`);
    }
  } finally {
    await s1.close();
  }
});
