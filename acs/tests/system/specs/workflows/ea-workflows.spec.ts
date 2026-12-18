import { test } from '@/system/fixtures/workflow.fixture';
import { WORKFLOW_RETRY } from '@system/helpers/workflow.config';
import {
  stepEICRejectAndResubmit,
  stepUnsubmit,
  stepVerifyAwaitingSubmission,
  stepVerifyDecisionMade,
  stepVerifyRevisionDecisionMade,
} from '@system/helpers/workflow.helpers';
import { LOCKS } from '@/system/constants/test-locks';

const JOURNAL = 'ea';

test.describe.serial('Workflows - EA', () => {
  test('should unsubmit a manuscript for ACS ES&T Air', { lock: LOCKS.SCHOLAR1_EDITOR }, async ({ pageManager }) => {
    await stepUnsubmit(pageManager, JOURNAL);
  });

  test('should appear in Awaiting Submission after unsubmit for ACS ES&T Air', async ({ browser, baseURL }) => {
    test.setTimeout(WORKFLOW_RETRY.timeout);
    await stepVerifyAwaitingSubmission(browser, baseURL!, JOURNAL);
  });

  test('should immediate reject and resubmit for ACS ES&T Air', { lock: LOCKS.SCHOLAR1_EDITOR }, async ({
    pageManager,
  }) => {
    await stepEICRejectAndResubmit(pageManager, JOURNAL);
  });

  test('should appear in Decision Made after reject for ACS ES&T Air', async ({ browser, baseURL }) => {
    test.setTimeout(WORKFLOW_RETRY.timeout);
    await stepVerifyDecisionMade(browser, baseURL!, JOURNAL);
  });

  // Verifies the decision workflow-revision commits — so it needs that setup
  // in the SAME run, which is why the `workflows` project depends on it.
  // NOT skipped (an older comment here claimed it was; no `.skip` ever
  // backed that up, so this verified a step nothing local ran).
  test('should appear in Decision Made after revision for ACS ES&T Air', async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(WORKFLOW_RETRY.timeout);
    await stepVerifyRevisionDecisionMade(browser, baseURL!, JOURNAL);
  });
});
