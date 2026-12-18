import { test } from '@/system/fixtures/types/interfaces';
import { TIMEOUTS } from '@/system/constants/test-timeouts';
import { ManuscriptTableHeaders } from '@/system/fixtures/types/enums';
import { RESUBMISSION_TITLE_SUFFIX } from '@system/helpers/WorkflowResubmission';
import { verifyReingestedManuscript } from '@system/helpers/workflow.helpers';
import { INGESTION_JOURNALS } from '@/system/fixtures/config/journal-titles';
import { readResubmitted } from '@system/helpers/workflow.resubmitted';
import { logger } from '@/system/utils/logger.instance';

// Verify S1 re-ingests a resubmitted manuscript. The workflow-resubmissions setup
// resubmits a rejected manuscript with "- Resubmission test" appended to its title,
// which moves it back to "Under Consideration" with a NEW manuscript id. This finds
// that card BY TITLE (the id changed, so id lookup is no use) on EITHER author
// account (account3 or account2 — see verifyReingestedManuscript), opens it, and
// asserts the editorial-review page matches — mirroring the ingestion tests.
//
// Active in CI (job `workflow-resubmission-ingestion`, after workflow-resubmissions).
// Precondition: the workflow-resubmissions setup has run first to seed the cards.

const COLUMN = ManuscriptTableHeaders.UNDER_CONSIDERATION;

// Which journals workflow-resubmissions actually resubmitted this run.
//
// A journal it skipped has nothing to ingest, and asserting one anyway reports
// a SEEDING gap as a test failure — run 43364188969 (2026-11-13) resubmitted 2
// of 8 and failed the other 6. Resubmission is downstream of reject, which
// skips any journal with no rejectMscId, so this is routine rather than
// exceptional. Same cross-job rule the revision half already follows: when a
// step skips, its downstream verify skips on the SAME condition.
//
// `null` means the record is not there at all — a local run of this project on
// its own, or the artifact failing to download. Then verify EVERYTHING, the
// pre-existing behaviour: a missing record must never be read as "nothing was
// resubmitted", because that would skip all 8 and leave the job vacuously
// green. Noisy red beats silent green.
const resubmitted = readResubmitted();

if (!resubmitted) {
  logger.warn(
    '[workflow-resubmission-ingestion] no resubmitted.json — verifying every ' +
      'journal. If workflow-resubmissions ran, its artifact did not reach this job.',
  );
}

test.describe('Resubmission - Scholar1 ingestion', () => {
  for (const { code, label } of INGESTION_JOURNALS) {
    test(`Should verify successful ingestion for Resubmission test for ${label}`, async ({
      pageManager,
      browser,
    }) => {
      test.setTimeout(TIMEOUTS.INGESTION);
      test.skip(
        resubmitted !== null && !resubmitted[code],
        `[${code}] workflow-resubmissions did not resubmit this journal — ` +
          'nothing to ingest (it had no rejected manuscript in "Decision Made")',
      );
      // The exact title workflow-resubmissions submitted under. Without it the
      // lookup falls back to the marker and is satisfied by any manuscript this
      // journal has ever resubmitted, so the verify would pass on an earlier
      // run's work (2026-11-18).
      await verifyReingestedManuscript(
        pageManager,
        browser,
        COLUMN,
        code,
        label,
        RESUBMISSION_TITLE_SUFFIX,
        resubmitted?.[code]?.title,
      );
    });
  }
});
