import * as fs from 'fs';
import { test } from '@/system/fixtures/types';
import { logger } from '@/system/utils/logger.instance';
import { APP_PATHS } from '@/system/fixtures/journal-config/journal-configs';
import { WORKFLOW_COLUMNS } from '@system/helpers/workflow.config';
import { Scholar1Manager } from '@/system/utils/Scholar1Manager';
import { LOCKS } from '@/system/constants/test-locks';
import { SLOT_MSC_KEY, WORKFLOW_JOURNAL_CODES } from '@/system/fixtures/journal-config/workflow-submission-config';
import {
  MSC_IDS_PATH,
  readPendingSlots,
  workflowAcsId,
  type WorkflowJournalEntry,
  type WorkflowMscData,
} from '@system/helpers/workflow.data';
import AuthorDashboard from '@/system/pages/home/AuthorDashboard';

// The eight the chain drives — NOT Object.keys(WORKFLOW_JOURNAL_CONFIGS), which
// also holds ACS Omega as a transfer destination and would make this census
// demand an `ao` entry that can never exist.
const REQUIRED_JOURNALS = WORKFLOW_JOURNAL_CODES;
const AUTH_STATE_ACCOUNT2 = 'tests/system/fixtures/auth/auth-account2.json';

async function fetchAccount2MscIds(
  browserInstance: import('@playwright/test').Browser,
  baseURL: string,
): Promise<Record<string, WorkflowMscData>> {
  const context = await browserInstance.newContext({
    storageState: AUTH_STATE_ACCOUNT2,
    baseURL,
  });
  const page = await context.newPage();
  try {
    await page.goto(APP_PATHS.DASHBOARD);
    const dashboard = new AuthorDashboard(page);
    const data = await dashboard.getFirstMscIdAndTitlePerJournal();
    logger.info(`[workflow-setup] account2 msc-ids fetched (found: ${Object.keys(data).join(', ')})`);
    return data;
  } finally {
    await context.close();
  }
}

test('build msc-ids from workflow submissions', { lock: LOCKS.SCHOLAR1_EDITOR }, async ({ pageManager, browser }) => {
  const pending = readPendingSlots();

  await pageManager.home.navigateTo(APP_PATHS.DASHBOARD);
  await pageManager.authorDashboard.waitForColumnVisible(WORKFLOW_COLUMNS.awaitingSubmission);

  const baseURL = new URL(pageManager.getPage().url()).origin;
  const existing: Record<string, WorkflowJournalEntry> = fs.existsSync(MSC_IDS_PATH)
    ? JSON.parse(fs.readFileSync(MSC_IDS_PATH, 'utf-8'))
    : {};
  // A LIVE SCAN OVERWRITES. On the auto-discovery path the dashboard is the
  // single source of truth, so start from an EMPTY object: whatever is in
  // "Under Consideration" right now IS the answer, and anything carried over
  // from the previous file is by definition a manuscript this chain has already
  // consumed (unsubmit moves it to "Awaiting Submission", so its id is spent).
  //
  // Merging was the bug: `{ ...existing }` kept entries the scan did not
  // replace — notably account2, which resolveWorkflowMscOrNull() falls back to —
  // so a run would happily unsubmit an id it had already used and Scholar1 would
  // answer "you can not unsubmit as this manuscript is in draft" (= already
  // unsubmitted). Measured 2026-10-28: a rescan returned all 8 previously-
  // consumed ids unchanged.
  //
  // The pending-file path still merges, deliberately: a run that seeds only one
  // slot (e.g. `-g "fresh revision manuscript"`) must not wipe the other slots'
  // ids that an earlier seeding recorded.
  const merged: Record<string, WorkflowJournalEntry> = pending.length
    ? { ...existing }
    : {};

  if (!pending.length) {
    logger.info('[workflow-setup] No pending files — using dashboard auto-discovery.');
    const account3Data = await pageManager.authorDashboard.getFirstMscIdAndTitlePerJournal();
    for (const [journal, newData] of Object.entries(account3Data)) {
      merged[journal] = {
        ...(existing[journal] ?? {}),
        account3: { ...newData, acsId: workflowAcsId('account3') },
      };
      logger.info(
        `[workflow-setup] [${journal}] from account3: mscId=${newData.mscId}, rejectMscId=${newData.rejectMscId ?? '(none)'}`,
      );
    }
    logger.info(`[workflow-setup] account3 msc-ids written (found: ${Object.keys(account3Data).join(', ')})`);

    // A journal we couldn't rediscover must NOT keep the stale account3 entry that
    // came in from the committed msc-ids.json (merged = { ...existing }). Otherwise
    // unsubmit/reject would silently act on a manuscript that no longer matches, and
    // the dashboard step would search a title that isn't there (see OL/SE going
    // stale while AM stayed current). Drop it so getMscId() falls back to account2
    // or throws loudly instead of reusing old data.
    // `merged` started empty on this path, so there is nothing stale to delete —
    // this now only reports which journals the scan could not find.
    const missing = REQUIRED_JOURNALS.filter((j) => !account3Data[j]?.mscId);
    for (const journal of missing) {
      if (merged[journal]?.account3) {
        delete merged[journal].account3;
        logger.warn(
          `[workflow-setup] [${journal}] not found on account3 dashboard — cleared stale account3 entry`,
        );
      } else {
        logger.warn(`[workflow-setup] No MSC found for journal: ${journal}`);
      }
    }

    // A journal with an mscId but no rejectMscId only had ONE manuscript in
    // "Under Consideration" — the scan gives the 1st to unsubmit and the 2nd to
    // reject, so there is no reject target. That used to pass silently here and
    // surface much later as an opaque Scholar1 failure, because getMscRejectId()
    // fell back to mscId and the reject step went after the manuscript unsubmit
    // had just consumed (AM / am-2026-16967a). The fallback is gone, so reject
    // now skips the journal — say so HERE, where the cause is visible.
    const noRejectTarget = REQUIRED_JOURNALS.filter(
      (j) => account3Data[j]?.mscId && !account3Data[j]?.rejectMscId,
    );
    for (const journal of noRejectTarget) {
      logger.warn(
        `[workflow-setup] [${journal}] only 1 manuscript in "Under Consideration" on account3 — ` +
          'no rejectMscId, so reject/resubmit will skip this journal. Reseed with the ' +
          'workflow-submissions setup to get a second manuscript.',
      );
    }
  } else {
    const pendingIds: Record<string, Record<string, string>> = {};

    for (const { journalCode, slot, title } of pending) {
      const mscId = await pageManager.authorDashboard.getMscIdByTitle(title);

      if (!mscId) {
        logger.warn(`[workflow-setup] ${journalCode}/${slot}: mscId not found for "${title}"`);
        continue;
      }

      pendingIds[journalCode] ??= {};
      pendingIds[journalCode][SLOT_MSC_KEY[slot]] = mscId;
      if (slot === 'unsubmit') {
        pendingIds[journalCode].title = title;
      }

      logger.info(`[workflow-setup] [${journalCode}] from account3 (submitted): ${slot} → ${mscId}`);
    }

    for (const [journal, data] of Object.entries(pendingIds)) {
      // Merge into the existing account3 data rather than replacing it — a run
      // that only submits a subset of slots (e.g. revision only) must not wipe
      // out mscId/rejectMscId/title that a previous run already recorded.
      merged[journal] = {
        ...(existing[journal] ?? {}),
        account3: {
          ...(existing[journal]?.account3 ?? {}),
          ...(data as unknown as WorkflowMscData),
          acsId: workflowAcsId('account3'),
        },
      };
    }
    logger.info(`[workflow-setup] account3 msc-ids written (${Object.keys(pendingIds).length} journals)`);
  }

  const account2Data = await fetchAccount2MscIds(browser, baseURL);
  for (const [journal, newData] of Object.entries(account2Data)) {
    merged[journal] = {
      ...(merged[journal] ?? {}),
      account2: { ...newData, acsId: workflowAcsId('account2') },
    };
    logger.info(
      `[workflow-setup] [${journal}] from account2: mscId=${newData.mscId}, rejectMscId=${newData.rejectMscId ?? '(none)'}`,
    );
  }

  // Mirror the account3 cleanup above for account2. A journal we couldn't
  // rediscover on the account2 dashboard must NOT keep the stale account2 entry
  // inherited from the committed msc-ids.json (merged = { ...existing }).
  // Without this, when account3 was also cleared (journal gone from both
  // dashboards) getMscId() silently serves the stale committed account2 id and
  // unsubmit searches Scholar1 for a manuscript that exists on neither account
  // — the OL/SE "looks for an msc that isn't in account2 or 3" bug. Dropping it
  // makes getMscId() throw loudly ("Re-run workflow-setup") instead.
  const missingAccount2 = REQUIRED_JOURNALS.filter((j) => !account2Data[j]?.mscId);
  for (const journal of missingAccount2) {
    if (merged[journal]?.account2) {
      delete merged[journal].account2;
      logger.warn(
        `[workflow-setup] [${journal}] not found on account2 dashboard — cleared stale account2 entry`,
      );
    }
  }

  // Mirror the account3 reject-target warning. account2 is the gap-filler that
  // getMscRejectId falls back to when account3 has no reject id, so a journal
  // short a second manuscript on BOTH accounts has no reject target anywhere.
  const noRejectAccount2 = REQUIRED_JOURNALS.filter(
    (j) => account2Data[j]?.mscId && !account2Data[j]?.rejectMscId,
  );
  for (const journal of noRejectAccount2) {
    logger.warn(
      `[workflow-setup] [${journal}] only 1 manuscript in "Under Consideration" on account2 — ` +
        'no account2 rejectMscId to gap-fill with.',
    );
  }

  fs.writeFileSync(MSC_IDS_PATH, JSON.stringify(merged, null, 2));
  logger.info('[workflow-setup] msc-ids.json written.');

  // ── Precondition guard: an account can be functional-but-empty ─────────────
  // The whole workflow chain (unsubmit → reject → resubmit → revision) CONSUMES
  // pre-existing manuscripts sitting in the accounts' "Under Consideration"
  // swimlane — it doesn't create them. setup-auth's self-heal only checks that an
  // account is *functional* (it can log in, and still owns the manuscripts it is
  // on record as owning), never that it holds manuscripts ready for THIS chain —
  // "emptiness is not a health signal" (see AccountSelfHeal.ts). So
  // a drained account, or one self-heal rotated to a fresh ACS ID, sails through
  // and every downstream job fails obscurely much later (e.g. resubmission-
  // ingestion "no manuscript found" on all 8 journals). Catch it here, once, with
  // an actionable message.
  //
  // account3 is the chain's primary account, but it is NOT the only one it can
  // run on: every step resolves account3 first and falls back to account2
  // (resolveWorkflowMscOrNull / resolveLiveCandidates), and each dashboard verify
  // runs as whichever account owns the manuscript. So an empty account3 with a
  // populated account2 is a warning, not a stop — only both being empty is fatal.
  // The census MUST come from the live dashboard, never from `merged`. `merged`
  // starts as a copy of the committed msc-ids.json, and the pending branch above
  // has no "clear stale entries" pass (only the auto-discovery branch does), so
  // counting it reports whatever the FILE last recorded. On 2026-09-14 that read
  // "account3: 8/8" while the account itself held nothing — the guard below never
  // fired, every journal skipped for want of a manuscript, and the run still
  // reported passed. Re-scanning costs a few seconds and is what makes this guard
  // mean anything.
  await pageManager.home.navigateTo(APP_PATHS.DASHBOARD);
  const liveAccount3 = await pageManager.authorDashboard.getFirstMscIdAndTitlePerJournal();

  const account3Usable = REQUIRED_JOURNALS.filter((j) => liveAccount3[j]?.mscId);
  // account2Data is already a live scan (fetchAccount2MscIds), so use it directly.
  const account2Usable = REQUIRED_JOURNALS.filter((j) => account2Data[j]?.mscId);
  // Reject coverage is a SEPARATE number from unsubmit coverage: a journal needs a
  // 2nd Under-Consideration manuscript to have a reject target at all. Reporting
  // only the unsubmit count read as "8/8, all good" on a run where most journals
  // had nothing for reject to act on.
  const rejectUsable = REQUIRED_JOURNALS.filter(
    (j) => liveAccount3[j]?.rejectMscId || account2Data[j]?.rejectMscId,
  );
  logger.warn(
    '[workflow-setup] manuscript census — ' +
      `account3: ${account3Usable.length}/${REQUIRED_JOURNALS.length} (${account3Usable.join(', ') || 'none'}) | ` +
      `account2: ${account2Usable.length}/${REQUIRED_JOURNALS.length} (${account2Usable.join(', ') || 'none'})`,
  );
  logger.warn(
    `[workflow-setup] reject targets — ${rejectUsable.length}/${REQUIRED_JOURNALS.length} ` +
      `(${rejectUsable.join(', ') || 'none'}); journals without one are skipped by reject/resubmit`,
  );
  // "0 usable" is ambiguous and the ambiguity is expensive: the scan skips any
  // card whose id is still "Awaiting Manuscript ID", so an account whose lane is
  // EMPTY and one whose lane is FULL of manuscripts Scholar1 never registered
  // both report `account3: 0/8 (none)`. They need opposite answers — seed the
  // account, or replace it. Measured 2026-12-16 on account3 `wf_261121_705297`:
  // 29 cards under consideration, every one "Awaiting Manuscript ID" and five
  // days old, reported as 0/8 for four consecutive nights and read as "never
  // seeded" each time. Say which it is, here, where the census is read.
  if (account3Usable.length === 0) {
    const lane = await pageManager.authorDashboard
      .describeUnderConsideration()
      .catch(() => null);

    if (!lane) {
      logger.warn('[workflow-setup] account3 lane shape — could not be read.');
    } else if (lane.cards === 0) {
      logger.warn(
        '[workflow-setup] account3 lane shape — "Under Consideration" is EMPTY (0 cards). ' +
          'Nothing has been seeded, or prior runs consumed it: reseed with the ' +
          'workflow-submissions setup.',
      );
    } else {
      logger.warn(
        `[workflow-setup] account3 lane shape — "Under Consideration" holds ${lane.cards} card(s) but ` +
          `${lane.registered} carry an msc id; ${lane.awaitingId} are still "Awaiting Manuscript ID". ` +
          'The account is NOT empty — Scholar1 has not registered its submissions, so the chain has ' +
          'nothing it can act on. If those cards are more than an hour old this is a broken account, ' +
          'not the registration lag: rotate it rather than reseeding it.',
      );
    }
  }

  if (account3Usable.length === 0 && account2Usable.length === 0) {
    throw new Error(
      '[workflow-setup] neither account3 nor account2 has manuscripts in "Under Consideration" — the workflow ' +
        'chain consumes existing manuscripts and cannot run on empty accounts. This usually means both were ' +
        'drained by prior runs (the chain consumes what it processes), or self-heal rotated one to a fresh ' +
        'ACS ID (check active-accounts.json — a replacement is always empty, rotation cannot fix this). ' +
        'Reseed by running the workflow-submissions setup, then re-run the workflow chain.',
    );
  }
  if (account3Usable.length === 0) {
    // Not fatal: the chain runs on account2 for every journal account2 owns.
    // Note this drains account2 as well, so reseed account3 before the next run.
    logger.warn(
      '[workflow-setup] account3 has no manuscripts in "Under Consideration" — falling back to account2 for ' +
        `all ${account2Usable.length} journal(s) it owns (${account2Usable.join(', ')}). Reseed account3 with ` +
        'the workflow-submissions setup: this run consumes account2 instead.',
    );
  } else if (account2Usable.length === 0) {
    logger.warn(
      '[workflow-setup] account2 has no manuscripts under consideration — gap-filling for reject/resubmit/revision is unavailable; the chain will run on account3 only.',
    );
  }

  const s1Email = process.env.WORKFLOW_USER;
  const s1Password = process.env.WORKFLOW_PW;
  const acsId = process.env.ACS;
  const acsPw = process.env.PW;
  if (s1Email && s1Password) {
    const s1 = new Scholar1Manager();
    try {
      await s1.open();
      await s1.login.signIn(s1Email, s1Password);
      if (acsId && acsPw) {
        await s1.establishParagonPlusSession(acsId, acsPw);
        logger.info('[workflow-setup] Paragon Plus SSO session established.');
      }
      await s1.saveAuthState();
      logger.info('[workflow-setup] Scholar1 auth state saved.');
    } catch (error) {
      // Best-effort, deliberately not fatal. This test's deliverable is msc-ids,
      // which is already built and persisted above; saving the Scholar1 auth
      // state is only a convenience for the projects that drive S1. A broken
      // editor login must not throw away a good seed — unsubmit / reject /
      // revision each sign in themselves and fail with this same message.
      logger.error(
        `[workflow-setup] Scholar1 auth state NOT saved: ${(error as Error).message}`,
      );
    } finally {
      await s1.close();
    }
  }
});
