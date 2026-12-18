import { test } from '@/system/fixtures/types';
import { submitWorkflowManuscript } from '@system/helpers/WorkflowMinimalSubmission';
import {
  WORKFLOW_JOURNAL_CODES,
  WORKFLOW_JOURNAL_CONFIGS,
  type WorkflowSlot,
} from '@/system/fixtures/journal-config/workflow-submission-config';
import { TIMEOUTS } from '@/system/constants/test-timeouts';

// Submit one fresh, title-tagged manuscript per slot every run so downstream
// workflows never depend on positional "whatever's under consideration" guessing.
// Without a tagged manuscript a slot falls back to auto-discovery scanning
// (AuthorDashboard.scanUnderConsideration), which is what caused the AM/JF "not in
// editorial queue yet" bug (stale 3rd-manuscript guess). Run this manually before
// workflow-setup when you want guaranteed-clean targets for a run.
//
// ALL FOUR SLOTS NOW COVER ALL 8 JOURNALS (unsubmit/reject were `['ol']` until
// 2026-10-27). Seeding only ol meant the other 7 journals consumed whatever
// ACS Tests happened to leave in "Under Consideration" minutes earlier, which is
// a manuscript Scholar1 has not finished registering — the "no Unsubmit link"
// failures. Measured the same day, running the whole chain locally:
//   - unsubmit / reject: 1 journal did real work, 7 skipped. Their dashboards
//     skipped in lockstep, so the jobs were GREEN while exercising one journal.
//   - revision (already all 8): 8/8 committed, dashboard 8 passed.
//   - workflow-resubmissions: a pure no-op (`account3: (none) | account2: (none)`),
//     because nothing had been rejected for it to resubmit — which in turn left
//     workflow-resubmission-ingestion with no AM/ES manuscript to verify (2 failed).
// Seeding all four slots is what turns those green-but-idle jobs into real
// coverage, and it feeds the reject -> resubmit -> resubmission-ingestion chain.
//
// Cost: 32 submissions per seeding run instead of 18 (~70 min). This project is
// NOT an automatic dependency, so that is a deliberate manual step.
//
// The old comment here said unsubmit/reject stayed ol-only because "am is skipped
// — see am-workflows.spec.ts". That was stale: there is no skip in am-workflows.spec.ts,
// or in any other journal spec.
const SLOT_JOURNALS: Record<WorkflowSlot, readonly string[]> = {
  // unsubmit stays ol-only ON PURPOSE: it consumes the FIRST card per journal,
  // and ACS Tests' submissions-setup already puts one there every run. Verified
  // 2026-10-29 — a plain live scan gives unsubmit 8/8 with no seeding at all.
  //
  // reject covers all 8 (re-extended 2026-10-29). scanUnderConsideration()
  // assigns positionally — 1st card -> mscId (unsubmit), 2nd -> rejectMscId — so
  // a journal holding only ONE manuscript has no reject target and
  // workflow-reject skips it. Measured the same day: `reject targets — 5/8`,
  // with am/es holding a single card and ea none, so 3 of 8 journals skipped
  // while the other 5 rejected cleanly. Seeding a dedicated, title-tagged reject
  // manuscript per journal is exactly what this list is for: it removes the
  // positional guess.
  //
  // NOTE the ol-only revert on 2026-10-28 was made on a WRONG diagnosis — that
  // minimal submissions land in Scholar1 as drafts. They do not; "in draft" on a
  // Scholar1 page means ALREADY UNSUBMITTED. The real bug was
  // MSCDetails.unsubmit() using isVisible(), which never waits.
  unsubmit: ['ol'],
  reject: WORKFLOW_JOURNAL_CODES,
  revision: WORKFLOW_JOURNAL_CODES,
  // Only journals whose Scholar1 transfer shape is confirmed in workflow.transfer.ts.
  // No `ea` — ACS ES&T Air is out of scope for transfer (2026-11-17), so seeding
  // it a transfer manuscript would submit work nothing ever acts on. Keep in step
  // with ALL_TRANSFER_JOURNALS in workflow.transfer.ts.
  transfer: ['ol', 'am', 'es', 'ja', 'se', 'jo', 'jf'],
};

test.describe.serial('Workflow submissions — fresh manuscripts per run', () => {
  // No blanket wipe of PENDING_DIR here, deliberately.
  //
  // Each test below writes its OWN `<journal>-<slot>.json`, overwriting whatever
  // was there, so a wipe buys nothing for a slot being re-seeded. What it DID
  // cost was batching: this file is describe.serial and all 32 slots take ~70
  // min, which outlives the auth session (~1 h), so the run has to be split with
  // `-g "fresh <slot> manuscript"` — and a wipe deletes the other batches' files.
  //
  // Scoping the wipe by `Object.keys(SLOT_JOURNALS)` does NOT fix that: that is
  // always all four slots whatever `-g` selects, so it wipes everything anyway.
  // Measured 2026-10-27 — after seeding unsubmit, reject, revision and transfer
  // in sequence only the last batch's files survived, workflow-setup had nothing
  // to map, fell back to the positional scan and handed the unsubmit slot the
  // NEWEST cards (submitted minutes earlier, not yet registered in Scholar1), so
  // all 8 journals reported "no Unsubmit link".
  //
  // A stale file for a journal this run did not re-seed is harmless:
  // workflow-setup resolves the recorded title against the live dashboard and
  // logs "mscId not found" / skips when it has gone.

  for (const [slot, journals] of Object.entries(SLOT_JOURNALS) as [WorkflowSlot, readonly string[]][]) {
    for (const journal of journals) {
      test(`submit fresh ${slot} manuscript for ${journal}`, async ({
        pageManager,
      }) => {
        test.setTimeout(TIMEOUTS.SUBMISSION_COMPLETE + 120_000);
        await submitWorkflowManuscript(
          pageManager,
          journal,
          slot,
          WORKFLOW_JOURNAL_CONFIGS[journal],
        );
      });
    }
  }
});
