import { expect, type Browser } from '@playwright/test';
import PageManager from '@/system/utils/PageManager';
import { ACSTestHelper } from './ACSTestHelper';
import { TIMEOUTS } from '@/system/constants/test-timeouts';
import { APP_PATHS } from '@/system/fixtures/journal-config/journal-configs';
import {
  WORKFLOW_COLUMNS,
  TRANSFER_TITLE_SUFFIX,
  REVISION_TITLE_SUFFIX,
} from './workflow.config';
import { WORKFLOW_ACCOUNT_AUTH } from './workflow.data';
import {
  WORKFLOW_JOURNAL_CONFIGS,
  type WorkflowJournalConfig,
} from '@/system/fixtures/journal-config/workflow-submission-config';
import { logger } from '@/system/utils/logger.instance';
import { OSANO_HEADERS } from '@/system/constants/browser-options';

// Re-exported so existing importers keep working; the marker itself is defined
// in workflow.config.ts alongside every other title marker (see TITLE_MARKERS).
export { REVISION_TITLE_SUFFIX };

const PERMISSIONS_FIELD =
  'Permissions and Credit Lines for Previously Published Figures and Tables';
const PERMISSIONS_NO_OPTION =
  'No, I have not used any previously published figures or tables in my manuscript or supporting information.';

// Only shown for some manuscript types (e.g. Article, not Additions and
// Corrections) — required when present, so it's filled in if it appears
// rather than assumed to always be there. The decline option is picked by
// clickDeclineRadioOption() instead of an exact sentence: this question exists
// only on the revision form (no journal's normal submission renders it), so its
// copy isn't covered by any other test and a stale string here costs a 150s
// timeout per journal instead of a clear failure.
const COVER_ART_FIELD = 'Cover Art Submission';

// Submit one manuscript under revision by its msc id. The card sits in the
// author's "Decision Made" swimlane (Immediate Major Revision) with a Start
// Revision button. Same file uploads (manuscript + cover letter) as
// resubmitWorkflowManuscript, plus the Permissions/Credit-Lines question this
// flow introduces.
export async function reviseWorkflowManuscript(
  pageManager: PageManager,
  journalCode: string,
  config: WorkflowJournalConfig,
): Promise<void> {
  const helper = new ACSTestHelper(pageManager);
  const { manuscriptManager, modal, authorDashboard, home } = pageManager;

  await home.navigateTo(APP_PATHS.DASHBOARD);
  await authorDashboard.waitForColumnVisible(WORKFLOW_COLUMNS.decisionMade);

  // Scan + act as a unit: read the journal's currently-revisable card and
  // click Start Revision on the same fresh dashboard load, so the msc id can't
  // drift between scanning it and using it.
  const mscId = await authorDashboard.startRevisionForJournal(
    journalCode,
    WORKFLOW_COLUMNS.decisionMade,
  );
  if (!mscId) {
    logger.warn(
      `[workflow-revision-submissions] ${journalCode}: no revisable manuscript — skipping`,
    );
    return;
  }

  const manuscript = (manuscriptManager as any)[config.manuscriptKey];
  const { fileUpload, manuscriptInfo, termsAndConditions } = manuscript;

  await helper.performFileUploads(fileUpload, modal);
  await helper.waitForUploadComplete();

  await manuscriptInfo.clickRadioOption(PERMISSIONS_FIELD, PERMISSIONS_NO_OPTION);

  const coverArtFieldSet = manuscriptInfo.getFieldSet(COVER_ART_FIELD);
  const hasCoverArtField = await coverArtFieldSet
    .first()
    .isVisible({ timeout: 5000 })
    .catch(() => false);
  if (hasCoverArtField) {
    await manuscriptInfo.clickDeclineRadioOption(COVER_ART_FIELD);
  }

  // Give the pre-populated title exactly one revision marker, then exactly one
  // transfer marker — same strip-then-append guard as resubmitWorkflowManuscript,
  // so a manuscript revised more than once doesn't accrete either suffix.
  //
  // Both markers are stripped before either is appended, so the order is fixed at
  // "<base> - Revision test - For transfer" however many times this runs. The
  // transfer marker goes LAST because workflow-transfer matches it as a substring
  // (getResubmittedManuscriptTitle), while anything matching the revision marker
  // keeps working either way.
  const currentTitle = await manuscriptInfo.getManuscriptTitleText();
  let base = currentTitle;
  let stripped = true;
  while (stripped) {
    stripped = false;
    if (base.endsWith(TRANSFER_TITLE_SUFFIX)) {
      base = base.slice(0, -TRANSFER_TITLE_SUFFIX.length);
      stripped = true;
    }
    if (base.endsWith(REVISION_TITLE_SUFFIX)) {
      base = base.slice(0, -REVISION_TITLE_SUFFIX.length);
      stripped = true;
    }
  }
  await manuscriptInfo.fillManuscriptTitle(
    `${base}${REVISION_TITLE_SUFFIX}${TRANSFER_TITLE_SUFFIX}`,
  );

  await manuscript.clickReviewSubmission();
  await helper.submitManuscript(manuscript, termsAndConditions);

  await expect(manuscript.completeSubmissionForm).toBeVisible({
    timeout: TIMEOUTS.SUBMISSION_COMPLETE,
  });

  logger.warn(
    `[workflow-revision-submissions] ${journalCode}: revised ${mscId} ` +
      `— designated as this journal's transfer target ("${TRANSFER_TITLE_SUFFIX.trim()}")`,
  );
}

// Revise one journal, recording a failure instead of throwing. A single
// journal can fail for reasons that have nothing to do with the other seven —
// most often the backend 500ing on the submit POST (seen 2026-09-25 on OL and
// JO, while JA submitted fine on the same session seconds earlier). Letting
// that throw here would abandon every journal after it, so the failure is
// collected and reviseManuscriptsWithStartRevision() raises them all at the
// end. Recovery is free: the next journal starts by navigating back to the
// dashboard, so a page left on a failed review form doesn't leak forward.
async function reviseOne(
  pageManager: PageManager,
  journal: string,
  failures: string[],
): Promise<void> {
  const config = WORKFLOW_JOURNAL_CONFIGS[journal];
  if (!config) {
    logger.warn(
      `[workflow-revision-submissions] [${journal}] no journal config — skipping`,
    );
    return;
  }

  try {
    await reviseWorkflowManuscript(pageManager, journal, config);
  } catch (error) {
    // The URL carries the draft guid, which is what identifies the manuscript
    // that failed — the run's auto-screenshot now shows whichever journal ran
    // last, so the summary has to say this itself.
    const reason = `${firstLine(error)} (${pageManager.getPage().url()})`;
    logger.warn(
      `[workflow-revision-submissions] ${journal}: FAILED — ${reason}`,
    );
    // The one-line summary above is for the end-of-run list; it drops Playwright's
    // call log, which is the only thing that says WHY a click failed ("intercepts
    // pointer events" vs "element is not stable" vs "waiting for element to be
    // visible"). Without it a 150s click timeout is undiagnosable from the job log
    // alone — log the full error too.
    logger.warn(
      `[workflow-revision-submissions] ${journal}: full error —\n${
        error instanceof Error ? (error.stack ?? error.message) : String(error)
      }`,
    );
    failures.push(`${journal}: ${reason}`);
  }
}

// Playwright errors are multi-line and ANSI-coloured; one clean line per
// journal keeps the summary at the end readable.
function firstLine(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  // eslint-disable-next-line no-control-regex
  return message.split('\n')[0].replace(/\u001b\[\d+m/g, '').trim();
}

// Scan the "Decision Made" swimlane on BOTH author accounts (account3 =
// current session, account2 = its own context — same dual-account approach as
// workflow.setup / resubmitRejectedManuscripts), then revise one manuscript
// per journal as the account that owns it (account3 preferred).
export async function reviseManuscriptsWithStartRevision(
  pageManager: PageManager,
  browser: Browser,
): Promise<void> {
  const column = WORKFLOW_COLUMNS.decisionMade;

  // The app raises the "Demographic Data Collection" modal on the dashboard, and
  // its full-page .modal__overlay eats every click underneath: the action button
  // is visible, enabled and stable, yet 69+ retries over 150s all report
  // `<div class="modal"> from <div class="missing-data"> subtree intercepts
  // pointer events`. NOTHING registers this handler for us — the test fixture
  // included, despite a comment here that used to claim otherwise. Account3
  // started raising the modal on 2026-12-09 and took all 8 journals of both this
  // step and workflow-revision-submissions down with it.
  await pageManager.home.dismissDemographicPromptWhenShown();
  await pageManager.home.navigateTo(APP_PATHS.DASHBOARD);
  const account3Found =
    await pageManager.authorDashboard.getRevisableMscIdsPerJournal(column);
  const baseURL = new URL(pageManager.getPage().url()).origin;

  const context = await browser.newContext({
    storageState: WORKFLOW_ACCOUNT_AUTH.account2,
    baseURL,
    // `use.extraHTTPHeaders` does not reach a context made here, so pass them
    // explicitly, matching openAuthorDashboardAs. Defensive consistency only:
    // probed live on 2026-10-02 and the Osano banner does NOT appear on this
    // dashboard either way (zero osano nodes with and without these headers),
    // so this is NOT the cause of the "Start Revision" click hanging 150s on
    // account2 — that is still open. Do not cite this as the fix.
    extraHTTPHeaders: OSANO_HEADERS,
  });
  const account2 = new PageManager(await context.newPage());
  // Same overlay, same handler — see the note above the account3 call.
  await account2.home.dismissDemographicPromptWhenShown();

  try {
    await account2.home.navigateTo(APP_PATHS.DASHBOARD);
    const account2Found =
      await account2.authorDashboard.getRevisableMscIdsPerJournal(column);

    const account3Journals = Object.keys(account3Found);
    const account2Journals = Object.keys(account2Found).filter(
      (journal) => !account3Found[journal],
    );

    logger.warn(
      `[workflow-revision-submissions] account3: ${account3Journals.join(', ') || '(none)'} | account2: ${account2Journals.join(', ') || '(none)'}`,
    );

    const failures: string[] = [];
    for (const journal of account3Journals) {
      await reviseOne(pageManager, journal, failures);
    }
    for (const journal of account2Journals) {
      await reviseOne(account2, journal, failures);
    }

    const attempted = account3Journals.length + account2Journals.length;
    if (failures.length > 0) {
      throw new Error(
        `[workflow-revision-submissions] ${failures.length} of ${attempted} journal(s) failed to revise:\n  ${failures.join('\n  ')}`,
      );
    }
  } finally {
    await context.close();
  }
}
