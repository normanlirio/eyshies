import { test } from '@/system/fixtures/types/interfaces';
import { TIMEOUTS } from '@/system/constants/test-timeouts';
import { ManuscriptTableHeaders } from '@/system/fixtures/types/enums';
import { TRANSFER_SUBMITTED_SUFFIX } from '@system/helpers/workflow.config';
import { verifyReingestedManuscript } from '@system/helpers/workflow.helpers';
import { readTransferred } from '@system/helpers/workflow.transferred';
import { INGESTION_JOURNALS } from '@/system/fixtures/config/journal-titles';
import { TRANSFER_ACCEPT_TARGETS } from '@system/helpers/WorkflowTransferAcceptance';
import { logger } from '@/system/utils/logger.instance';

// Verify S1 ingests a manuscript submitted through the TRANSFER path. The
// transferred manuscript lands in "Under Consideration" under the TARGET
// journal with a NEW msc id, so the card is found BY TITLE (the "- Transfer
// test" marker) on EITHER account — see verifyReingestedManuscript.
//
// Precondition: workflow-transfer-accept has run. That one step accepts the
// offer, starts the draft it leaves behind and submits it, because the draft's
// `data-qa-id` — its only handle — exists nowhere else.
//
// The title keeps the SOURCE journal's `ACS_<CODE>` token and timestamp, which
// is why these tests are still keyed per source journal even though the
// manuscript now belongs to the target.
const COLUMN = ManuscriptTableHeaders.UNDER_CONSIDERATION;

// Only the journals the transfer flow actually covers — derived from
// TRANSFER_ACCEPT_TARGETS rather than listed again here, so the scope cannot
// drift from the step that produces the manuscripts. `ea` is out of scope by
// team decision (2026-11-17) and so is absent from that map; iterating all eight
// would leave it as a test that can only ever skip, which reads like coverage
// and is not.
const TRANSFER_INGESTION_JOURNALS = INGESTION_JOURNALS.filter(
  ({ code }) => code in TRANSFER_ACCEPT_TARGETS,
);

const transferred = readTransferred();

// ABSENT and EMPTY are not the same thing. No record at all means the artifact
// is missing or unreadable and this job cannot tell what happened, so it
// verifies everything rather than passing vacuously; an empty record is the
// accept step reporting that it transferred nothing, so every journal skips.
if (!transferred) {
  logger.warn(
    '[transfer-ingestion] no transferred.json — cannot tell which journals were ' +
      'transferred this run, so verifying all of them. If workflow-transfer-accept ran, ' +
      'its artifact did not reach this job.',
  );
}

test.describe('Transfer - Scholar1 ingestion', () => {
  for (const { code, label } of TRANSFER_INGESTION_JOURNALS) {
    test(`Should verify successful ingestion for Transfer test for ${label}`, async ({
      pageManager,
      browser,
    }) => {
      test.setTimeout(TIMEOUTS.INGESTION);
      test.skip(
        transferred !== null && !transferred[code],
        `[${code}] workflow-transfer-accept transferred nothing for this journal, so there is no transferred manuscript to ingest`,
      );
      // The exact title the accept step submitted under. Without it the lookup
      // falls back to the marker, and a transferred manuscript KEEPS its source
      // journal's ACS_<CODE> token, so every manuscript ever transferred out of
      // this journal is an equally good match (2026-11-18).
      await verifyReingestedManuscript(
        pageManager,
        browser,
        COLUMN,
        code,
        label,
        TRANSFER_SUBMITTED_SUFFIX,
        transferred?.[code]?.title,
      );
    });
  }
});
