import { test } from '@/system/fixtures/types';
import { resubmitRejectedManuscripts } from '@system/helpers/WorkflowResubmission';

// Revision submissions-setup. Self-contained — reads nothing from msc-ids.json:
//   1. Scan the "Decision Made" swimlane on BOTH accounts (2 & 3) for one rejected
//      manuscript per journal (account3 preferred — same as unsubmit/reject).
//   2. Record those msc ids as each journal's revisionMscId (into msc-ids.json).
//   3. Resubmit each as the owning account: Start Resubmission → upload manuscript
//      (upload only) → cover letter → append "Resubmission test" to the title →
//      Review Submission → accept T&C → Submit.
// Run AFTER the reject flow.

// Active in CI (job `workflow-resubmissions`, after the reject flow). Each run
// resubmits real staging manuscripts — that's intended here, same as the
// reject/unsubmit setups.
test('resubmit rejected manuscripts from Decision Made (accounts 2 & 3)', async ({
  pageManager,
  browser,
}) => {
  test.setTimeout(20 * 60_000);
  await resubmitRejectedManuscripts(pageManager, browser);
});
