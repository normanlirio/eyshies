import { test } from '@/system/fixtures/workflow.fixture';
import { WORKFLOW_RETRY } from '@system/helpers/workflow.config';
import {
  stepJAImmediateRejectAndResubmit,
  stepUnsubmit,
  stepVerifyAwaitingSubmission,
  stepVerifyDecisionMade,
  stepVerifyRevisionDecisionMade,
} from '@system/helpers/workflow.helpers';
import { LOCKS } from '@/system/constants/test-locks';

const JOURNAL = 'ja';

test.describe.serial('Workflows - JA', () => {
  test('should unsubmit a manuscript for JACS', { lock: LOCKS.SCHOLAR1_EDITOR }, async ({ pageManager }) => {
    await stepUnsubmit(pageManager, JOURNAL);
  });

  test('should appear in Awaiting Submission after unsubmit for JACS', async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(WORKFLOW_RETRY.timeout);
    await stepVerifyAwaitingSubmission(browser, baseURL!, JOURNAL);
  });

  test('should immediate reject and resubmit for JACS', { lock: LOCKS.SCHOLAR1_EDITOR }, async ({
    pageManager,
  }) => {
    await stepJAImmediateRejectAndResubmit(pageManager, JOURNAL);
  });

  test('should appear in Decision Made after reject for JACS', async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(WORKFLOW_RETRY.timeout);
    await stepVerifyDecisionMade(browser, baseURL!, JOURNAL);
  });

  // Verifies the decision workflow-revision commits — so it needs that setup
  // in the SAME run, which is why the `workflows` project depends on it.
  // NOT skipped (an older comment here claimed it was; no `.skip` ever
  // backed that up, so this verified a step nothing local ran).
  test('should appear in Decision Made after revision for JACS', async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(WORKFLOW_RETRY.timeout);
    await stepVerifyRevisionDecisionMade(browser, baseURL!, JOURNAL);
  });
});
