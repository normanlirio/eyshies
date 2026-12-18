import { expect, test, type Browser } from '@playwright/test';
import PageManager from '@/system/utils/PageManager';
import type { TransferredDraft } from '@/system/pages/home/AuthorDashboard';
import { APP_PATHS } from '@/system/fixtures/journal-config/journal-configs';
import { JOURNAL_TITLES } from '@/system/fixtures/config/journal-titles';
import { logger } from '@/system/utils/logger.instance';
import { WORKFLOW_COLUMNS } from './workflow.config';
import { WORKFLOW_ACCOUNT_AUTH } from './workflow.data';
import { completeTransferredSubmission } from './WorkflowTransferSubmission';
import { initTransferred, recordTransferred } from './workflow.transferred';

const LOG_LABEL = '[workflow-transfer-accept]';

// Card status headings this flow reads.
const CARD_STATUS = {
  // In "Decision Made", before and after the author responds.
  offered: 'Transfer Offered',
  accepted: 'Transfer Offer Accepted',
  // In "Awaiting Submission": the draft an accepted transfer creates.
  awaitingTransferred: 'Awaiting Transferred Submission',
} as const;

/**
 * The journal the author picks from the transfer offer, per source journal.
 *
 * EVERY journal IN SCOPE needs an entry. Setting the target in Scholar1's
 * "Transfer to:" dropdown does NOT accept the offer on the author's behalf — the
 * author still gets "Respond to Offer"; their modal just offers that one journal.
 * This map used to list `ol` alone, on the belief that am/se/jo/jf/ea "never show
 * Respond to Offer", and because the scan filters through it those seven journals
 * were DISCARDED after being found: the step reported `account3: (none)` while the
 * dashboard plainly held seven offered cards (2026-10-30).
 *
 * So a MISSING entry silently drops a journal, which is why `ea`'s absence is
 * called out rather than left to be noticed: ACS ES&T Air is out of scope for
 * transfer by team decision (2026-11-17). It is also absent from
 * ALL_TRANSFER_JOURNALS in workflow.transfer.ts, so nothing ever offers it —
 * the two lists must be changed together. **Do not "fix" this by adding `ea`
 * back.**
 *
 * Mirror workflow.transfer.ts — each value is the journal that step offers:
 * TRANSFER_TARGETS (am/se/jo/jf/ea), TRANSFER_SELECTIONS (es/ja), and for `ol`
 * both ao and jo are offered, so the author picks jo here.
 */
export const TRANSFER_ACCEPT_TARGETS: Record<string, string> = {
  ol: JOURNAL_TITLES.ACS_JO,
  am: JOURNAL_TITLES.ACS_JO,
  es: JOURNAL_TITLES.ACS_JO,
  ja: JOURNAL_TITLES.ACS_JO,
  se: JOURNAL_TITLES.ACS_AM,
  jo: JOURNAL_TITLES.ACS_AO,
  jf: JOURNAL_TITLES.ACS_AO,
  // No `ea` — out of scope, see above.
};

/**
 * Accept one journal's transfer offer, then verify both sides: the source card
 * flips to "Transfer Offer Accepted" and a draft appears in "Awaiting Submission".
 *
 * The draft is identified by `data-qa-id` (the id that was NOT in the column
 * before accepting), never by title — titles repeat and these drafts accumulate.
 * Returns null when this journal has no pending offer on this account.
 */
export async function acceptTransferOfferForJournal(
  pageManager: PageManager,
  journalCode: string,
): Promise<{ mscId: string; title: string; draftId: string } | null> {
  const targetJournal = TRANSFER_ACCEPT_TARGETS[journalCode];
  if (!targetJournal) {
    throw new Error(
      `${LOG_LABEL} no transfer target configured for "${journalCode}" — ` +
        'add it to TRANSFER_ACCEPT_TARGETS, or leave it out if Scholar1 sets its target.',
    );
  }

  const column = WORKFLOW_COLUMNS.decisionMade;
  const { authorDashboard, transferOfferModal, home } = pageManager;

  await home.navigateTo(APP_PATHS.DASHBOARD);
  await authorDashboard.waitForColumnVisible(column);

  // Record the transferred drafts already parked in "Awaiting Submission" BEFORE
  // accepting, so the one this run creates can be told apart from them by id.
  // Read on the same load as the click below — nothing has been accepted yet.
  const draftsBefore = new Set(
    (
      await authorDashboard.getCardsByStatus(
        WORKFLOW_COLUMNS.awaitingSubmission,
        CARD_STATUS.awaitingTransferred,
      )
    ).map((draft) => draft.qaId),
  );

  // Scan + act as a unit: the card is read and clicked on the same fresh
  // dashboard load, so neither the msc id nor the title can drift in between.
  const offered = await authorDashboard.respondToTransferOfferForJournal(
    journalCode,
    column,
  );
  if (!offered) {
    logger.warn(`${LOG_LABEL} [${journalCode}] no pending transfer offer — skipping`);
    return null;
  }

  const { mscId, title } = offered;
  logger.warn(
    `${LOG_LABEL} [${journalCode}] accepting ${mscId} "${title}" — transferring to "${targetJournal}"`,
  );
  await transferOfferModal.transferTo(targetJournal);

  // The card keeps its old status until the dashboard is re-fetched, so poll a
  // fresh load rather than asserting against the page the modal closed on.
  await expect
    .poll(
      async () => {
        await home.navigateTo(APP_PATHS.DASHBOARD);
        return authorDashboard.getCardStatusInColumn(column, mscId);
      },
      {
        message:
          `${LOG_LABEL} [${journalCode}] ${mscId} never reached ` +
          `"${CARD_STATUS.accepted}" in "${column}"`,
        timeout: 120000,
        intervals: [5000],
      },
    )
    .toBe(CARD_STATUS.accepted);

  // The draft this created, identified as the one whose data-qa-id wasn't in
  // the column before — unambiguous even against an identically-titled draft.
  let draft: { qaId: string; title: string } | undefined;
  await expect
    .poll(
      async () => {
        await home.navigateTo(APP_PATHS.DASHBOARD);
        const drafts = await authorDashboard.getCardsByStatus(
          WORKFLOW_COLUMNS.awaitingSubmission,
          CARD_STATUS.awaitingTransferred,
        );
        draft = drafts.find((candidate) => !draftsBefore.has(candidate.qaId));
        return draft?.title ?? null;
      },
      {
        message:
          `${LOG_LABEL} [${journalCode}] accepting ${mscId} left no new ` +
          `"${CARD_STATUS.awaitingTransferred}" draft in "${WORKFLOW_COLUMNS.awaitingSubmission}"`,
        timeout: 120000,
        intervals: [5000],
      },
    )
    // The new draft must also be THIS manuscript — a title mismatch means the id
    // diff picked up somebody else's transfer, not ours.
    .toBe(title);

  logger.warn(
    `${LOG_LABEL} [${journalCode}] ${mscId} — ${CARD_STATUS.accepted}; ` +
      `draft ${draft!.qaId} "${title}" now ${CARD_STATUS.awaitingTransferred} in "${targetJournal}"`,
  );
  return { mscId, title, draftId: draft!.qaId };
}

/**
 * Source journal title (struck through on the card) -> journal code.
 *
 * Source only. Targets are deliberately absent: ol/am/es/ja all transfer into
 * JO and jo/jf/ea into ACS Omega, so a target cannot identify anything.
 */
const SOURCE_JOURNAL_CODE_BY_TITLE: Record<string, string> = {
  [JOURNAL_TITLES.ACS_OL]: 'ol',
  [JOURNAL_TITLES.ACS_AM]: 'am',
  [JOURNAL_TITLES.ACS_ES]: 'es',
  [JOURNAL_TITLES.ACS_JA]: 'ja',
  [JOURNAL_TITLES.ACS_JF]: 'jf',
  [JOURNAL_TITLES.ACS_JO]: 'jo',
  [JOURNAL_TITLES.ACS_SE]: 'se',
  [JOURNAL_TITLES.ACS_EA]: 'ea',
};

/** The journal code a transferred draft came FROM, or null if unrecognised. */
export function sourceJournalCodeOf(draft: TransferredDraft): string | null {
  return SOURCE_JOURNAL_CODE_BY_TITLE[draft.sourceJournal] ?? null;
}

/**
 * Transferred drafts in "Awaiting Submission", grouped by source journal.
 *
 * Fallback for a run that did NOT do the accepting. Prefer the exact `draftId`
 * from acceptTransferOfferForJournal when you have it — a journal can have
 * several of these, since nothing ever completes them.
 */
export async function getTransferredDraftsBySourceJournal(
  pageManager: PageManager,
): Promise<Record<string, TransferredDraft[]>> {
  await pageManager.home.navigateTo(APP_PATHS.DASHBOARD);
  const drafts = await pageManager.authorDashboard.getTransferredDrafts(
    WORKFLOW_COLUMNS.awaitingSubmission,
    CARD_STATUS.awaitingTransferred,
  );

  const byJournal: Record<string, TransferredDraft[]> = {};
  for (const draft of drafts) {
    const code = sourceJournalCodeOf(draft);
    if (!code) {
      logger.warn(
        `${LOG_LABEL} draft ${draft.qaId} came from an unmapped journal ` +
          `"${draft.sourceJournal}" — ignoring`,
      );
      continue;
    }
    (byJournal[code] ??= []).push(draft);
  }
  return byJournal;
}

/** The /app/submission `journal` param, per transfer target title. */
const TARGET_JOURNAL_PARAM: Record<string, string> = {
  [JOURNAL_TITLES.ACS_JO]: 'acs-jo',
  [JOURNAL_TITLES.ACS_AM]: 'acs-am',
  [JOURNAL_TITLES.ACS_AO]: 'acs-ao',
};

/** The `status` /app/submission reports for a draft an accepted transfer left. */
const TRANSFERRED_DRAFT_STATUS = 'transferredAwaitingSubmission';

/**
 * Start the submission an accepted transfer left behind, opening
 * `/app/submission?journal=<target>&id=<draftId>&status=transferredAwaitingSubmission`.
 *
 * Starting only. Completing the form is a separate job, and note the form
 * belongs to the TARGET journal — a ja->jo draft fills against JO's config.
 */
export async function startTransferredSubmission(
  pageManager: PageManager,
  draft: Pick<TransferredDraft, 'qaId' | 'title' | 'targetJournal'>,
): Promise<void> {
  const journalParam = TARGET_JOURNAL_PARAM[draft.targetJournal];
  if (!journalParam) {
    throw new Error(
      `${LOG_LABEL} no /app/submission journal param for target ` +
        `"${draft.targetJournal}" — add it to TARGET_JOURNAL_PARAM.`,
    );
  }

  const { authorDashboard, home } = pageManager;
  const page = pageManager.getPage();

  await home.navigateTo(APP_PATHS.DASHBOARD);
  // The board renders in stages — columns land ~10s after the page does and the
  // cards after that — so wait for the column before looking for a card in it.
  // Without this the card's own 15s wait starts at navigation and can expire
  // before the column it lives in has even painted, which reads as "the draft is
  // gone" when it is simply not drawn yet (seen live 2026-11-16 on a cold page).
  await authorDashboard.waitForColumnVisible(WORKFLOW_COLUMNS.awaitingSubmission);
  await authorDashboard.continueTransferredSubmission(draft.qaId);

  await expect(page).toHaveURL(/\/app\/submission\?/, { timeout: 120000 });

  // Assert each param on its own rather than pattern-matching the query string:
  // matching the whole query pins the param ORDER, which is what made
  // URLS.register fail on a page that had loaded perfectly (2026-10-02).
  const params = new URL(page.url()).searchParams;
  // The journal is the point of the whole flow — the form must be the TARGET's.
  expect(params.get('journal')).toBe(journalParam);
  // Proves the card's data-qa-id IS the submission's publication id.
  expect(params.get('id')).toBe(draft.qaId);
  expect(params.get('status')).toBe(TRANSFERRED_DRAFT_STATUS);

  logger.warn(
    `${LOG_LABEL} started transferred submission ${draft.qaId} ` +
      `"${draft.title}" in "${draft.targetJournal}" (${journalParam})`,
  );
}

/**
 * Accept every pending transfer offer, one per journal, across BOTH accounts.
 *
 * The dual-account scan is not optional: the Scholar1 step decides as whichever
 * account owns the manuscript, so a single-account pass misses the other's.
 */
export async function acceptTransferOffersOnDashboard(
  pageManager: PageManager,
  browser: Browser,
  journals: readonly string[] = Object.keys(TRANSFER_ACCEPT_TARGETS),
): Promise<void> {
  const column = WORKFLOW_COLUMNS.decisionMade;

  // Start the record empty so this run only ever reports its own work. EMPTY
  // and ABSENT mean different things downstream — see workflow.step-record.ts.
  initTransferred();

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
    await pageManager.authorDashboard.getTransferOfferedMscIdsPerJournal(column);
  const baseURL = new URL(pageManager.getPage().url()).origin;

  const context = await browser.newContext({
    storageState: WORKFLOW_ACCOUNT_AUTH.account2,
    baseURL,
  });
  const account2 = new PageManager(await context.newPage());
  // Same overlay, same handler — see the note above the account3 call.
  await account2.home.dismissDemographicPromptWhenShown();

  try {
    await account2.home.navigateTo(APP_PATHS.DASHBOARD);
    const account2Found =
      await account2.authorDashboard.getTransferOfferedMscIdsPerJournal(column);

    const account3Journals = journals.filter((journal) => account3Found[journal]);
    const account2Journals = journals.filter(
      (journal) => !account3Found[journal] && account2Found[journal],
    );

    logger.warn(
      `${LOG_LABEL} ${CARD_STATUS.offered} — account3: ${account3Journals.join(', ') || '(none)'} | ` +
        `account2: ${account2Journals.join(', ') || '(none)'}`,
    );

    // Nothing offered anywhere means the Scholar1 transfer step didn't run (or
    // its offers were already responded to) — skip rather than pass green
    // having done nothing.
    test.skip(
      account3Journals.length + account2Journals.length === 0,
      `${LOG_LABEL} no "${CARD_STATUS.offered}" manuscript on either account for: ${journals.join(', ')} — run workflow-transfer first`,
    );

    // Accept, start AND submit, all in one step. Deliberately: `draftId` only
    // exists here, because it is resolved by diffing the column either side of
    // the accept. A separate job would have to be handed it — the same cross-job
    // rule that bit workflow-revision (see the 2026-08-06 gotchas in
    // acs/CLAUDE.md). Submitting is what gives workflow-transfer-ingestion
    // something to verify; without it the chain commits transfer decisions that
    // never become manuscripts.
    const acceptStartAndSubmit = async (
      account: PageManager,
      accountName: string,
      journal: string,
    ) => {
      const accepted = await acceptTransferOfferForJournal(account, journal);
      if (!accepted) return;

      const targetJournal = TRANSFER_ACCEPT_TARGETS[journal];
      await startTransferredSubmission(account, {
        qaId: accepted.draftId,
        title: accepted.title,
        targetJournal,
      });

      const submitted = await completeTransferredSubmission(
        account,
        journal,
        targetJournal,
      );
      if (!submitted) return;

      // Only a journal that actually submitted is recorded — that record is
      // what lets workflow-transfer-ingestion skip the rest instead of failing
      // them. Written per journal, so a run that dies part-way still reports
      // the journals it did finish.
      recordTransferred(journal, {
        mscId: accepted.mscId,
        title: submitted.title,
        targetJournal,
        draftId: accepted.draftId,
        account: accountName,
      });
    };

    // One journal can fail for reasons that have nothing to do with the other
    // seven (a backend 500 on the submit POST, most often), and these run
    // serially — so a throw here would abandon every journal after it and
    // report one failure as eight. Collect them and raise at the end, the same
    // shape reviseOne() uses.
    const failures: string[] = [];
    const runJournal = async (
      account: PageManager,
      accountName: string,
      journal: string,
    ) => {
      try {
        await acceptStartAndSubmit(account, accountName, journal);
      } catch (error) {
        const reason = `${firstLine(error)} (${account.getPage().url()})`;
        logger.warn(`${LOG_LABEL} [${journal}] FAILED — ${reason}`);
        // The one-line summary drops Playwright's call log, which is the only
        // thing that says WHY a click failed ("intercepts pointer events" vs
        // "waiting for element to be visible") — log the full error too.
        logger.warn(
          `${LOG_LABEL} [${journal}] full error —\n${
            error instanceof Error ? (error.stack ?? error.message) : String(error)
          }`,
        );
        failures.push(`${journal}: ${reason}`);
      }
    };

    for (const journal of account3Journals) {
      await runJournal(pageManager, 'account3', journal);
    }
    for (const journal of account2Journals) {
      await runJournal(account2, 'account2', journal);
    }

    if (failures.length) {
      throw new Error(
        `${LOG_LABEL} ${failures.length} of ` +
          `${account3Journals.length + account2Journals.length} journal(s) failed:\n` +
          failures.map((f) => `  - ${f}`).join('\n'),
      );
    }
  } finally {
    await context.close();
  }
}

// Playwright errors are multi-line and ANSI-coloured; one clean line per
// journal keeps the summary at the end readable.
function firstLine(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  // eslint-disable-next-line no-control-regex
  return message.split('\n')[0].replace(/\u001b\[\d+m/g, '').trim();
}
