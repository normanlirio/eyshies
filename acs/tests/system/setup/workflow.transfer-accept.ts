import { test } from '@/system/fixtures/types';
import { acceptTransferOffersOnDashboard } from '@system/helpers/WorkflowTransferAcceptance';

// Author-side half of the transfer workflow — run AFTER workflow-transfer.
// Scans "Decision Made" on both accounts for a "Transfer Offered" card, then
// per journal: Respond to Offer -> pick the target -> Transfer Submission, and
// verifies the card flips to "Transfer Offer Accepted".
//
// Scope is TRANSFER_ACCEPT_TARGETS — only journals whose Scholar1 step leaves
// the choice to the author. Accepting leaves an "Awaiting Transferred
// Submission" draft; completing it is a separate, unautomated step.
test('accept transfer offers from Decision Made (accounts 2 & 3)', async ({
  pageManager,
  browser,
}) => {
  // 20 minutes, matching workflow-resubmissions and workflow-revision-submissions
  // — the two other steps that SUBMIT one manuscript per journal.
  //
  // It used to be WORKFLOW_REJECT (10 min), which was right when this step only
  // accepted an offer. Now it also starts and submits the draft, at ~1.5 min per
  // journal: measured 2026-11-16, six journals took 9.4 min and the test was
  // killed mid-way through the seventh at exactly 10 min. That reported as "2 of
  // 8 journal(s) failed" — jf's draft poll cut short, then ea dying on "Target
  // page, context or browser has been closed" — i.e. ONE budget overrun wearing
  // two journals' names. If this grows again, raise it here rather than reading
  // the cascade as two journal faults.
  test.setTimeout(20 * 60_000);
  await acceptTransferOffersOnDashboard(pageManager, browser);
});
