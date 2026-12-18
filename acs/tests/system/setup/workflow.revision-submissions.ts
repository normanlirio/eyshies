import { test } from '@/system/fixtures/types';
import { reviseManuscriptsWithStartRevision } from '@system/helpers/WorkflowRevisionSubmission';

// Revision submission setup — mirrors workflow.resubmissions.ts. Scans the
// "Decision Made" swimlane on both accounts (2 & 3) for manuscripts showing a
// Start Revision button (from an Immediate Major Revision decision), then
// submits each: Start Revision -> upload manuscript file only -> answer the
// Permissions and Credit Lines question -> append "- Revision test" to the
// title -> Review Submission -> accept T&C -> Submit. Seeds a future
// revision-ingestion verify. Run AFTER the revision flow.
test('revise manuscripts from Decision Made (accounts 2 & 3)', async ({
  pageManager,
  browser,
}) => {
  test.setTimeout(20 * 60_000);
  await reviseManuscriptsWithStartRevision(pageManager, browser);
});
