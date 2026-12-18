import { test } from '@/system/fixtures/types';
import { Scholar1Manager } from '@/system/utils/Scholar1Manager';
import { logger } from '@/system/utils/logger.instance';
import { workflowCredentials, workflowJournals, resolveWorkflowMscOrNull, logMscIdsInUse, voidSlotForJournal } from '@system/helpers/workflow.data';
import { TIMEOUTS } from '@/system/constants/test-timeouts';
import { LOCKS } from '@/system/constants/test-locks';

// Unsubmit runs for every journal (unlike reject, which is limited to am/ol/se).
const journals = Object.keys(workflowJournals) as (keyof typeof workflowJournals)[];

// NOT describe.serial: in serial mode the first failing journal SKIPS every
// remaining one, so a single un-unsubmittable manuscript hid the other seven.
// The project pins `workers: 1` (see playwright.config.ts) which is what keeps
// the shared Scholar1 editor session — Scholar1 allows one editor login at a
// time — while still letting each journal run and report its own result.
test.describe('Unsubmit manuscripts', { lock: LOCKS.SCHOLAR1_EDITOR }, () => {
  // Scholar1 allows one editor login at a time, so sign in ONCE for the whole
  // serial block rather than 8 times. A serial-group retry re-runs beforeAll, so
  // a fresh session is restored on retry. LOCKS.SCHOLAR1_EDITOR above extends the
  // exclusion to the other S1-driving projects when they share a run.
  let s1: Scholar1Manager;

  test.beforeAll(async () => {
    test.setTimeout(TIMEOUTS.WORKFLOW_UNSUBMIT);
    logMscIdsInUse('workflow-unsubmit');
    s1 = new Scholar1Manager();
    await s1.open({ loadStoredAuth: false });
    await s1.login.signIn(workflowCredentials.email, workflowCredentials.password);
  });

  test.afterAll(async () => {
    await s1?.close();
  });

  for (const journal of journals) {
    test(`unsubmit ${journal}`, async () => {
      test.setTimeout(TIMEOUTS.WORKFLOW_UNSUBMIT);
      // FAIL, do not skip. Every journal is expected to unsubmit, so "no id to
      // work with" is a failure of that expectation and has to be visible.
      // A skip reads as "nothing to do" and hid real breakage for days.
      const resolved = resolveWorkflowMscOrNull(journal, 'unsubmit');
      if (!resolved) {
        throw new Error(
          `[workflow-unsubmit] [${journal}] no unsubmit mscId in msc-ids.json on ` +
            'either account. Run workflow-setup first to rescan live — and note its ' +
            'census line: `account3: 0/8 | account2: 0/8` usually means the auth ' +
            'state had expired (an expired session renders an EMPTY dashboard), not ' +
            'that the accounts are empty.',
        );
      }
      const { mscId } = resolved;

      // Return to journal selection before each journal so every test starts from
      // the same known state, whatever the previous one left on screen.
      await s1.dashboard.goHome();
      logger.warn(`[workflow-unsubmit] [${journal}] unsubmitting ${mscId}`);
      await s1.dashboard.selectJournal(workflowJournals[journal]);
      await s1.adminDashboard.searchManuscript(mscId);
      await s1.searchResults.viewDetails();
      await s1.mscDetails.clickManuscriptFiles();

      const wasUnsubmitted = await s1.mscDetails.unsubmit(mscId);
      if (!wasUnsubmitted) {
        // FAIL, do not skip. The requirement is that every journal unsubmits, so
        // a journal that could not is a failure and must be visible as one — a
        // skip reads as "nothing to do" and hides it. (This used to log
        // "already unsubmitted" and return GREEN, then later test.skip(); both
        // concealed real breakage.)
        //
        // The slot is still voided first so a later dashboard verify skips
        // rather than hunting a card nobody moved.
        voidSlotForJournal(journal, 'unsubmit');
        throw new Error(
          `[workflow-unsubmit] [${journal}] "${mscId}" could NOT be unsubmitted — ` +
            'Scholar1 offered no Unsubmit link and gave no recognised reason. See the ' +
            'error above from MSCDetails.unsubmit() for the page state.',
        );
      }

      await s1.mscDetails.saveAndSend();
      await s1.mscDetails.verifyUnsubmitted();
      logger.warn(`[workflow-unsubmit] [${journal}] done (mscId=${mscId})`);
    });
  }
});
