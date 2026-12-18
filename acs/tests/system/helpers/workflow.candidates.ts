import * as fs from 'fs';
import { type Browser } from '@playwright/test';
import { logger } from '@/system/utils/logger.instance';
import { openAuthorDashboardAs } from './workflow.helpers';
import { TRANSFER_TITLE_SUFFIX } from './workflow.config';
import { ManuscriptTableHeaders } from '@/system/fixtures/types/enums';
import {
  SLOT_MSC_KEY,
  type WorkflowSlot,
} from '@/system/fixtures/journal-config/workflow-submission-config';
import {
  MSC_IDS_PATH,
  WORKFLOW_ACCOUNT_AUTH,
  getMscRawData,
  getTaggedMscId,
  workflowAcsId,
  type WorkflowAccount,
  type WorkflowJournalEntry,
} from './workflow.data';
import { accountFromStorageState } from '@/system/fixtures/config/test-config';

// Live "who do I act on?" resolution, shared by the workflow projects that decide on
// whatever is still under consideration (revision, transfer).
//
// Reading a slot's id out of msc-ids.json isn't safe here: workflow-setup records
// those ids before unsubmit/reject run, so the recorded manuscript may already be
// decisioned and out of the editorial queue by now. Scanning right before acting
// means whatever we find is untouched by the earlier flows.

export interface WorkflowCandidate {
  mscId: string;
  title: string;
  account: WorkflowAccount;
}

// "account3 = wf_260903_301331 (from active-accounts.json)" — the ACS ID actually
// signed in, not the slot name. A rotation (AccountSelfHeal) writes the winner to
// active-accounts.json, which overrides the test-config default, so the slot name
// on its own doesn't tell you which account a run really used.
export function describeAccount(account: WorkflowAccount): string {
  const resolved = accountFromStorageState(WORKFLOW_ACCOUNT_AUTH[account]);
  return resolved
    ? `${account} = ${resolved.acsID} (from ${resolved.source})`
    : account;
}

/**
 * The manuscript a previous step designated as this journal's transfer target,
 * found by TRANSFER_TITLE_SUFFIX in "Under Consideration".
 *
 * Checked on BOTH accounts, account3 first, for the same reason every other
 * workflow verify does: the revision that marked it ran as whichever account
 * owned the manuscript, so a single-account lookup silently misses whatever the
 * other account owns (the 2026-08-14 ingestion bug).
 *
 * Returns null when no marked card exists, which drops the caller back to the
 * positional scan — so this is a preference, never a new way to fail.
 */
type AuthorSession = Awaited<ReturnType<typeof openAuthorDashboardAs>>;

async function resolveDesignatedTransfer(
  journal: string,
  account3: AuthorSession,
  account2: AuthorSession,
): Promise<WorkflowCandidate | null> {
  const column = ManuscriptTableHeaders.UNDER_CONSIDERATION;

  for (const [account, session] of [
    ['account3', account3],
    ['account2', account2],
  ] as const) {
    const title = await session.dashboard.getResubmittedManuscriptTitle(
      journal,
      column,
      TRANSFER_TITLE_SUFFIX,
    );
    if (!title) continue;

    const mscId = await session.dashboard.getMscIdByTitle(title);
    if (!mscId) continue;

    return { mscId, title, account: account as WorkflowAccount };
  }
  return null;
}

// Scan both author accounts' dashboards (account3 preferred) for the manuscript
// currently under consideration per journal. A slot-tagged manuscript wins when one
// exists and is still under consideration; otherwise fall back to the live scan.
export async function resolveLiveCandidates(
  browser: Browser,
  baseURL: string,
  journals: readonly string[],
  slot: WorkflowSlot,
  label: string,
): Promise<Record<string, WorkflowCandidate>> {
  // openAuthorDashboardAs logs in when the saved storage state no longer restores the
  // session — otherwise the scan finds zero manuscripts and every journal skips on a
  // green run that did nothing.
  const account3 = await openAuthorDashboardAs(browser, baseURL, 'account3');
  const account2 = await openAuthorDashboardAs(browser, baseURL, 'account2');

  try {
    const account3Found = await account3.dashboard.getFirstMscIdAndTitlePerJournal();
    const account2Found = await account2.dashboard.getFirstMscIdAndTitlePerJournal();

    logger.warn(
      `${label} ${describeAccount('account3')} under consideration: ` +
        `${Object.keys(account3Found).join(', ') || '(none)'} ` +
        `(at ${account3.page.url()}) | ` +
        `${describeAccount('account2')}: ` +
        `${Object.keys(account2Found).join(', ') || '(none)'} ` +
        `(at ${account2.page.url()})`,
    );

    const candidates: Record<string, WorkflowCandidate> = {};
    for (const journal of journals) {
      const account3Entry = account3Found[journal];
      const account2Entry = account2Found[journal];

      const taggedMscId = getTaggedMscId(journal, slot);
      const idsStillPresent = account3Entry
        ? [
            account3Entry.mscId,
            account3Entry.rejectMscId,
            account3Entry.revisionMscId,
            account3Entry.transferMscId,
          ]
        : [];

      if (taggedMscId && idsStillPresent.includes(taggedMscId)) {
        candidates[journal] = { mscId: taggedMscId, title: account3Entry!.title, account: 'account3' };
        logger.warn(`${label} [${journal}] using tagged ${slot} manuscript ${taggedMscId}`);
        continue;
      }

      // A manuscript explicitly DESIGNATED for this slot beats the positional
      // guess below. Only transfer has such a marker today: workflow-revision-
      // submissions appends TRANSFER_TITLE_SUFFIX to the one manuscript it
      // revises per journal, which is then sitting in "Under Consideration" under
      // a NEW msc id (the revision changes it), so the title is the only handle —
      // and unlike msc-ids.json it needs no artifact to cross a CI job boundary.
      if (slot === 'transfer') {
        const designated = await resolveDesignatedTransfer(
          journal,
          account3,
          account2,
        );
        if (designated) {
          candidates[journal] = designated;
          logger.warn(
            `${label} [${journal}] using designated transfer manuscript ` +
              `${designated.mscId} on ${designated.account}`,
          );
          continue;
        }
      }

      const found = account3Entry ?? account2Entry;
      if (!found) continue;
      const account: WorkflowAccount = account3Entry ? 'account3' : 'account2';
      candidates[journal] = { mscId: found.mscId, title: found.title, account };
    }
    return candidates;
  } finally {
    await account3.context.close();
    await account2.context.close();
  }
}

// Persist what we're about to process into msc-ids.json's slot field. The downstream
// dashboard verify is a separate CI job with only the msc-ids artifact to go on —
// without this write it checks whatever workflow-setup guessed hours earlier. That
// job must re-upload the artifact afterwards too; see acs-workflows.yml.
export function persistCandidates(
  candidates: Record<string, WorkflowCandidate>,
  slot: WorkflowSlot,
): void {
  const raw: Record<string, WorkflowJournalEntry> = fs.existsSync(MSC_IDS_PATH) ? getMscRawData() : {};

  for (const [journal, candidate] of Object.entries(candidates)) {
    const existing = raw[journal]?.[candidate.account];
    // Who this really belongs to. The slot name alone can't say — see
    // WorkflowMscData.acsId. Stamped so it always reflects this run.
    const acsId = workflowAcsId(candidate.account);
    const thisSlot = { [SLOT_MSC_KEY[slot]]: candidate.mscId };

    // Touch ONLY this slot on an entry that already exists. The previous version
    // seeded `mscId`/`title` with `existing?.mscId ?? candidate.mscId`, which
    // RESURRECTED a slot another step had deliberately voided — and filled it
    // with THIS slot's manuscript. Seen in run 40449061934: workflow-unsubmit
    // voided jo's `mscId` after failing to unsubmit it, then workflow-revision
    // persisted its own candidate and put `jo-2026-025579` back, so
    // workflow-unsubmit-dashboard hunted a card nobody had moved and failed
    // after 7 attempts. An absent slot is a decision, not a gap to backfill.
    raw[journal] = {
      ...raw[journal],
      [candidate.account]: existing
        ? { ...existing, acsId, ...thisSlot }
        : {
            // Brand-new entry: seed the identity fields alongside the slot.
            mscId: candidate.mscId,
            title: candidate.title,
            acsId,
            ...thisSlot,
          },
    };
  }

  fs.writeFileSync(MSC_IDS_PATH, JSON.stringify(raw, null, 2));
}
