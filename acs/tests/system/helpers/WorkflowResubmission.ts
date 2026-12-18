import { expect, type Browser } from '@playwright/test';
import PageManager from '@/system/utils/PageManager';
import { ACSTestHelper } from './ACSTestHelper';
import { TIMEOUTS } from '@/system/constants/test-timeouts';
import { APP_PATHS } from '@/system/fixtures/journal-config/journal-configs';
import { WORKFLOW_COLUMNS, RESUBMISSION_TITLE_SUFFIX } from './workflow.config';
import {
  recordResubmitted,
  initResubmitted,
} from './workflow.resubmitted';
import { WORKFLOW_ACCOUNT_AUTH } from './workflow.data';
import {
  WORKFLOW_JOURNAL_CONFIGS,
  type WorkflowJournalConfig,
} from '@/system/fixtures/journal-config/workflow-submission-config';
import { logger } from '@/system/utils/logger.instance';
import { OSANO_HEADERS } from '@/system/constants/browser-options';

// Re-exported so existing importers keep working; the marker itself is defined
// in workflow.config.ts alongside every other title marker (see TITLE_MARKERS).
export { RESUBMISSION_TITLE_SUFFIX };

// Resubmit one rejected manuscript by its msc id. The card sits in the author's
// "Decision Made" swimlane (Rejected: Option to Resubmit) with a Start
// Resubmission button. The form is pre-populated, so we only re-upload the files,
// give the title a distinct suffix, review, accept the terms, and submit —
// a trimmed mirror of submitWorkflowManuscript.
export async function resubmitWorkflowManuscript(
  pageManager: PageManager,
  journalCode: string,
  config: WorkflowJournalConfig,
): Promise<{ mscId: string; title: string } | null> {
  const helper = new ACSTestHelper(pageManager);
  const { manuscriptManager, modal, authorDashboard, home } = pageManager;

  await home.navigateTo(APP_PATHS.DASHBOARD);
  await authorDashboard.waitForColumnVisible(WORKFLOW_COLUMNS.decisionMade);

  // Scan + act as a unit: read the journal's currently-resubmittable card and
  // click Start Resubmission on the same fresh dashboard load, so the msc id
  // can't drift between scanning it and using it.
  const mscId = await authorDashboard.startResubmissionForJournal(
    journalCode,
    WORKFLOW_COLUMNS.decisionMade,
  );
  if (!mscId) {
    logger.warn(
      `[workflow-resubmissions] ${journalCode}: no resubmittable manuscript — skipping`,
    );
    return null;
  }

  const manuscript = (manuscriptManager as any)[config.manuscriptKey];
  const { fileUpload, manuscriptInfo, termsAndConditions } = manuscript;

  await helper.performFileUploads(fileUpload, modal);
  await helper.waitForUploadComplete();

  // Give the pre-populated title exactly one resubmission marker. A manuscript
  // revised more than once would otherwise accrete the suffix
  // ("… - Resubmission test - Resubmission test"), so strip any existing trailing
  // markers before appending one.
  const currentTitle = await manuscriptInfo.getManuscriptTitleText();
  let base = currentTitle;
  while (base.endsWith(RESUBMISSION_TITLE_SUFFIX)) {
    base = base.slice(0, -RESUBMISSION_TITLE_SUFFIX.length);
  }
  await manuscriptInfo.fillManuscriptTitle(`${base}${RESUBMISSION_TITLE_SUFFIX}`);

  await manuscript.clickReviewSubmission();
  await helper.submitManuscript(manuscript, termsAndConditions);

  await expect(manuscript.completeSubmissionForm).toBeVisible({
    timeout: TIMEOUTS.SUBMISSION_COMPLETE,
  });

  logger.warn(
    `[workflow-resubmissions] ${journalCode}: resubmitted ${mscId}`,
  );

  return { mscId, title: `${base}${RESUBMISSION_TITLE_SUFFIX}` };
}

async function resubmitOne(
  pageManager: PageManager,
  journal: string,
  account: string,
): Promise<void> {
  const config = WORKFLOW_JOURNAL_CONFIGS[journal];
  if (!config) {
    logger.warn(
      `[workflow-resubmissions] [${journal}] no journal config — skipping`,
    );
    return;
  }

  const done = await resubmitWorkflowManuscript(pageManager, journal, config);

  // Only a journal that actually resubmitted is recorded — that record is what
  // lets workflow-resubmission-ingestion skip the rest instead of failing them.
  // Written per journal so a run that dies part-way still reports its work.
  if (done) recordResubmitted(journal, { ...done, account });
}

// Scan the "Decision Made" swimlane on BOTH author accounts (account3 = current
// session, account2 = its own context — same dual-account approach as
// workflow.setup), then resubmit one rejected manuscript per journal as the
// account that owns it (account3 preferred, mirroring resolveWorkflowMsc).
export async function resubmitRejectedManuscripts(
  pageManager: PageManager,
  browser: Browser,
): Promise<void> {
  const column = WORKFLOW_COLUMNS.decisionMade;

  // Start from an EMPTY record, not a deleted one: the verify reads absent as
  // "cannot tell, check everything" and empty as "nothing to check". Writing it
  // up front means a run that resubmits nothing still says so.
  initResubmitted();

  // account3 — the current session. Scan only to learn which journals it can
  // resubmit; the actual id is read fresh at resubmit time.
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
    await pageManager.authorDashboard.getRejectedMscIdsPerJournal(column);
  const baseURL = new URL(pageManager.getPage().url()).origin;

  // account2 — its own context.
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
      await account2.authorDashboard.getRejectedMscIdsPerJournal(column);

    // One journal per account, account3 preferred; account2 only fills gaps.
    const account3Journals = Object.keys(account3Found);
    const account2Journals = Object.keys(account2Found).filter(
      (journal) => !account3Found[journal],
    );

    logger.warn(
      `[workflow-resubmissions] account3: ${account3Journals.join(', ') || '(none)'} | account2: ${account2Journals.join(', ') || '(none)'}`,
    );

    // Resubmit per journal — each call re-scans and clicks on one fresh
    // dashboard load, so no stale id is carried over from the scan above.
    for (const journal of account3Journals) {
      await resubmitOne(pageManager, journal, 'account3');
    }
    for (const journal of account2Journals) {
      await resubmitOne(account2, journal, 'account2');
    }
  } finally {
    await context.close();
  }
}
