import { test } from '@/system/fixtures/types/interfaces';
import { TIMEOUTS } from '@/system/constants/test-timeouts';
import { ManuscriptTableHeaders } from '@/system/fixtures/types/enums';
import { REVISION_TITLE_SUFFIX } from '@system/helpers/WorkflowRevisionSubmission';
import { verifyReingestedManuscript } from '@system/helpers/workflow.helpers';
import { resolveWorkflowMscOrNull } from '@system/helpers/workflow.data';
import { INGESTION_JOURNALS } from '@/system/fixtures/config/journal-titles';

// Verify S1 re-ingests a submitted revision. The revision lands back in "Under
// Consideration" with a NEW manuscript id, so the card is found BY TITLE (the
// "- Revision test" marker) on EITHER account — see verifyReingestedManuscript.
//
// Precondition: workflow-revision-submissions has run and seeded the cards.
//
// A journal is SKIPPED when msc-ids.json records no revisionMscId for it. That
// field is written by workflow-revision with the manuscript it actually processed,
// so its absence means that journal had nothing under "Under Consideration" and the
// revision step skipped it — there is no revision to ingest, and asserting one
// would report a seeding gap as an ingestion failure. Same condition the upstream
// workflow-revision-dashboard skips on (resolveOrSkip), per the cross-job rule:
// when a step skips, its downstream verifies skip on the SAME condition.
//
// Run 42606435494 (2026-11-09) is why: am/es/se had no revision candidate, so this
// job failed 3/8 on "No re-ingested ... found" while the dashboard reported 8/8.

const COLUMN = ManuscriptTableHeaders.UNDER_CONSIDERATION;

test.describe('Revision - Scholar1 ingestion', () => {
  for (const { code, label } of INGESTION_JOURNALS) {
    test(`Should verify successful ingestion for Revision test for ${label}`, async ({
      pageManager,
      browser,
    }) => {
      test.setTimeout(TIMEOUTS.INGESTION);
      test.skip(
        !resolveWorkflowMscOrNull(code, 'revision'),
        `[${code}] no revisionMscId in msc-ids.json — workflow-revision skipped this journal, so there is no revision to ingest`,
      );
      await verifyReingestedManuscript(
        pageManager,
        browser,
        COLUMN,
        code,
        label,
        REVISION_TITLE_SUFFIX,
      );
    });
  }
});
