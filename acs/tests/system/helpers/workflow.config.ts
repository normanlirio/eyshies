export const WORKFLOW_RETRY = {
  maxRetries: 7,
  delayMs: 30000,
  // Verify now checks both author accounts per attempt (plus a possible login
  // fallback), so allow headroom over maxRetries * delayMs.
  timeout: 420000,
} as const;

export const WORKFLOW_COLUMNS = {
  awaitingSubmission: 'Awaiting Submission',
  decisionMade: 'Decision Made',
} as const;

/**
 * Appended by workflow-revision-submissions to the one manuscript it revises per
 * journal, designating it as that journal's transfer target.
 *
 * Why a TITLE marker and not an id: submitting a revision moves the manuscript
 * back to "Under Consideration" with a NEW msc id (see revision-ingestion.spec.ts),
 * so there is no id to record at the moment the revision is submitted. The title
 * is also the only channel that crosses CI job boundaries for free — it lives in
 * the platform, not in a file, so it needs no artifact upload the way
 * msc-ids.json does.
 *
 * It is deliberately NOT "- Revision test": that marker says how the manuscript
 * got here, this one says what it is reserved for. revision-ingestion verifies on
 * the former, transfer selects on the latter, so the two cannot fight over the
 * same card by accident.
 */
export const TRANSFER_TITLE_SUFFIX = ' - For transfer';

/**
 * Appended by workflow-resubmissions to a resubmitted manuscript's title so it is
 * distinguishable from the original rejected one; resubmission-ingestion finds
 * resubmitted cards by this marker.
 */
export const RESUBMISSION_TITLE_SUFFIX = ' - Resubmission test';

/**
 * Appended by workflow-revision-submissions to a revised manuscript's title;
 * revision-ingestion finds revised cards by this marker.
 */
export const REVISION_TITLE_SUFFIX = ' - Revision test';

/**
 * Appended by workflow-transfer-accept when it SUBMITS the draft an accepted
 * transfer left behind; transfer-ingestion finds the transferred manuscript by
 * this marker.
 *
 * Deliberately distinct from TRANSFER_TITLE_SUFFIX (" - For transfer"), which
 * means something else entirely: that one DESIGNATES the manuscript the Scholar1
 * transfer step should act on, and resolveDesignatedTransfer() matches it as a
 * substring. Neither string contains the other, so the two cannot be confused
 * with one another — check that again before rewording either.
 */
export const TRANSFER_SUBMITTED_SUFFIX = ' - Transfer test';

/**
 * EVERY marker the suite appends to a manuscript title, in one place.
 *
 * A title is "<prefix> - ACS_<CODE> <MMDD-HHMM> - <Type>" and a manuscript can
 * stack several markers on top of that ("... - Article - Revision test - For
 * transfer"), so anything that reads the TYPE back out of a title has to strip
 * all of them first — see submissionTypeFromTitle() in workflow.helpers.ts.
 *
 * ADD A NEW MARKER HERE, never as a loose constant: TRANSFER_TITLE_SUFFIX was
 * added on its own on 2026-10-05 and the type parser kept its own two-entry list,
 * so every ingestion verify read the type as "For transfer" and the two ingestion
 * jobs failed for a week.
 */
export const TITLE_MARKERS = [
  RESUBMISSION_TITLE_SUFFIX,
  REVISION_TITLE_SUFFIX,
  TRANSFER_TITLE_SUFFIX,
  TRANSFER_SUBMITTED_SUFFIX,
] as const;

/**
 * A title with every trailing marker removed, so what is left ends in the
 * manuscript type: "... - Article - Revision test - For transfer" -> "... - Article".
 *
 * Loops until nothing more comes off: a manuscript that cycles through the chain
 * stacks several markers, and stripping only the last one leaves the rest behind.
 */
export function stripTitleMarkers(title: string): string {
  let base = title.trim();
  let stripped = true;
  while (stripped) {
    stripped = false;
    for (const marker of TITLE_MARKERS) {
      if (base.endsWith(marker)) {
        base = base.slice(0, -marker.length);
        stripped = true;
      }
    }
  }
  return base;
}
