import { test } from '@/system/fixtures/workflow.fixture';
import { WORKFLOW_RETRY } from '@system/helpers/workflow.config';
import {
  stepOLImmediateRejectAndResubmit,
  stepUnsubmit,
  stepVerifyAwaitingSubmission,
  stepVerifyDecisionMade,
  stepVerifyRevisionDecisionMade,
} from '@system/helpers/workflow.helpers';
import { LOCKS } from '@/system/constants/test-locks';

const JOURNAL = 'ol';

test.describe.serial('Workflows - OL', () => {
  test('should unsubmit a manuscript for Organic Letters', { lock: LOCKS.SCHOLAR1_EDITOR }, async ({ pageManager }) => {
    await stepUnsubmit(pageManager, JOURNAL);
  });

  test('should appear in Awaiting Submission after unsubmit for Organic Letters', async ({ browser, baseURL }) => {
    test.setTimeout(WORKFLOW_RETRY.timeout);
    await stepVerifyAwaitingSubmission(browser, baseURL!, JOURNAL);
  });

  test('should immediate reject and resubmit for Organic Letters', { lock: LOCKS.SCHOLAR1_EDITOR }, async ({
    pageManager,
  }) => {
    await stepOLImmediateRejectAndResubmit(pageManager, JOURNAL);
  });

  test('should appear in Decision Made after reject for Organic Letters', async ({ browser, baseURL }) => {
    test.setTimeout(WORKFLOW_RETRY.timeout);
    await stepVerifyDecisionMade(browser, baseURL!, JOURNAL);
  });

  // Verifies the decision workflow-revision commits — so it needs that setup
  // in the SAME run, which is why the `workflows` project depends on it.
  // NOT skipped (an older comment here claimed it was; no `.skip` ever
  // backed that up, so this verified a step nothing local ran).
  test('should appear in Decision Made after revision for Organic Letters', async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(WORKFLOW_RETRY.timeout);
    await stepVerifyRevisionDecisionMade(browser, baseURL!, JOURNAL);
  });
});
