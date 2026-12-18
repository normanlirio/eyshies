import * as fs from 'fs';
import * as path from 'path';
import {
  SLOT_MSC_KEY,
  type WorkflowSlot,
} from '@/system/fixtures/journal-config/workflow-submission-config';
import { ingestion_account, workflow_account } from '@/system/fixtures/config/test-config';
import { logger } from '@/system/utils/logger.instance';

export const MSC_IDS_PATH = path.resolve(__dirname, '../fixtures/data/msc-ids.json');
export const PENDING_DIR = path.resolve(__dirname, '../fixtures/data/workflow-pending');

export interface WorkflowMscData {
  mscId: string;
  title: string;
  rejectMscId?: string;
  revisionMscId?: string;
  transferMscId?: string;
  /**
   * The ACS ID that owned this manuscript when the entry was written.
   *
   * `account2`/`account3` are SLOTS, not accounts. Without this stamp there is no
   * telling "this account lost its manuscripts" from "these belonged to the
   * slot's previous occupant". Absent on entries predating the field.
   */
  acsId?: string;
}

export interface WorkflowJournalEntry {
  account2?: WorkflowMscData;
  account3?: WorkflowMscData;
}

export interface PendingSlot {
  journalCode: string;
  slot: WorkflowSlot;
  title: string;
}

export function readPendingSlots(): PendingSlot[] {
  if (!fs.existsSync(PENDING_DIR)) return [];

  return fs
    .readdirSync(PENDING_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      const withoutExt = f.replace('.json', '');
      const dashIndex = withoutExt.indexOf('-');
      const journalCode = withoutExt.substring(0, dashIndex);
      const slot = withoutExt.substring(dashIndex + 1) as WorkflowSlot;
      const { title } = JSON.parse(fs.readFileSync(path.join(PENDING_DIR, f), 'utf-8'));
      return { journalCode, slot, title };
    });
}

export function getMscRawData(): Record<string, WorkflowJournalEntry> {
  return JSON.parse(fs.readFileSync(MSC_IDS_PATH, 'utf-8'));
}

// Strict lookup: returns an id ONLY if workflow-submissions tagged a manuscript for
// that slot this run — never falls back to rejectMscId/mscId, which is what handed
// back already-decisioned manuscripts before. Tagged submissions always land on
// account3.
export function getTaggedMscId(journal: string, slot: WorkflowSlot): string | undefined {
  if (!fs.existsSync(MSC_IDS_PATH)) return undefined;
  const entry = getMscRawData()[journal]?.account3 as
    | Record<string, string | undefined>
    | undefined;
  return entry?.[SLOT_MSC_KEY[slot]];
}

// Dump the msc-ids the current job actually loaded. Uses logger.warn on purpose:
// the logger level is WARN in CI, so info() lines are suppressed. Call this at the
// start of the unsubmit / dashboard jobs to see, in the CI console, exactly which
// ids/titles were resolved from the downloaded msc-ids artifact (vs. the committed
// file). `label` identifies the calling job.
export function logMscIdsInUse(label: string): void {
  let raw: Record<string, WorkflowJournalEntry>;
  try {
    raw = getMscRawData();
  } catch (err) {
    logger.warn(`[${label}] could not read msc-ids.json at ${MSC_IDS_PATH}: ${String(err)}`);
    return;
  }
  logger.warn(`[${label}] msc-ids in use (from ${MSC_IDS_PATH}):`);
  for (const [journal, entry] of Object.entries(raw)) {
    const a3 = entry.account3;
    const a2 = entry.account2;
    logger.warn(
      `[${label}]   ${journal}: ` +
        `account3={mscId:${a3?.mscId ?? '-'}, rejectMscId:${a3?.rejectMscId ?? '-'}, title:"${a3?.title ?? '-'}"} | ` +
        `account2={mscId:${a2?.mscId ?? '-'}, rejectMscId:${a2?.rejectMscId ?? '-'}, title:"${a2?.title ?? '-'}"}`,
    );
  }
}

export function getMscData(): Record<string, WorkflowMscData> {
  const raw = getMscRawData();
  return Object.fromEntries(
    Object.entries(raw).map(([k, v]) => [k, v.account3 ?? { mscId: '', title: '' }]),
  );
}

export function getMscAccount2Data(): Record<string, WorkflowMscData> {
  const raw = getMscRawData();
  return Object.fromEntries(
    Object.entries(raw)
      .filter(([, v]) => v.account2)
      .map(([k, v]) => [k, v.account2!]),
  );
}

export function getMscId(account: keyof WorkflowJournalEntry = 'account3'): Record<string, string> {
  const raw = getMscRawData();
  const result = Object.fromEntries(
    Object.entries(raw).map(([k, v]) => {
      const id = v[account]?.mscId;
      const fallback = account === 'account3' ? v.account2?.mscId : undefined;
      return [k, id || fallback || ''];
    }),
  );
  if (account === 'account3') {
    for (const [journal, id] of Object.entries(result)) {
      if (!id) throw new Error(`msc-ids.json: missing mscId for journal "${journal}" (no id in account3 or account2). Re-run workflow-setup.`);
    }
  }
  return result;
}

// Strict: only a manuscript actually tagged for the reject slot counts. The old
// `rejectMscId ?? mscId` fallback handed back the UNSUBMIT manuscript, which the
// unsubmit step processes first in the same spine run — so by the time reject
// searched it, it was out of the Scholar1 editorial queue and the run died on
// "Neither Make Recommendation nor Assign Executive Editor found" (AM,
// am-2026-16967a). A journal whose Under-Consideration scan only yielded one
// manuscript has no reject target at all; returning '' lets workflow.reject.ts's
// `if (!mscId) skip` guard fire instead of corrupting the unsubmit manuscript.
export function getMscRejectId(account: keyof WorkflowJournalEntry = 'account3'): Record<string, string> {
  const raw = getMscRawData();
  return Object.fromEntries(
    Object.entries(raw).map(([k, v]) => {
      const id = v[account]?.rejectMscId;
      if (id) return [k, id];
      if (account === 'account3') return [k, v.account2?.rejectMscId ?? ''];
      return [k, ''];
    }),
  );
}

export function getMscTransferId(account: keyof WorkflowJournalEntry = 'account3'): Record<string, string> {
  const raw = getMscRawData();
  return Object.fromEntries(
    Object.entries(raw).map(([k, v]) => {
      // STRICT: only a real transferMscId counts. The slots in msc-ids.json are
      // consumed in pipeline order (unsubmit -> reject -> revision -> transfer),
      // so falling back to an earlier slot always hands back a manuscript an
      // earlier step already spent — the bug that bit on 2026-08-06, 2026-08-14
      // and 2026-09-29. An empty string routes into the callers' skip guards,
      // which is the correct outcome: skip the journal rather than act on the
      // wrong manuscript. Mirrors getMscRejectId() above.
      const id = v[account]?.transferMscId;
      if (id) return [k, id];
      if (account === 'account3') return [k, v.account2?.transferMscId ?? ''];
      return [k, ''];
    }),
  );
}

export const workflowCredentials = {
  email: process.env.WORKFLOW_USER!,
  password: process.env.WORKFLOW_PW!,
};

export const workflowJournals = {
  am: 'ACS Applied Materials & Interfaces',
  ea: 'ACS ES&T Air',
  es: 'Environmental Science & Technology',
  ja: 'Journal of the American Chemical Society',
  jf: 'Journal of Agricultural and Food Chemistry',
  jo: 'The Journal of Organic Chemistry',
  ol: 'Organic Letters',
  se: 'ACS Sensors',
} as const;

export type WorkflowAccount = 'account2' | 'account3';

// Each author account's saved session. Open a context from this instead of
// logging in — an msc id is only visible on its owning account's dashboard.
export const WORKFLOW_ACCOUNT_AUTH: Record<WorkflowAccount, string> = {
  account2: 'tests/system/fixtures/auth/auth-account2.json',
  account3: 'tests/system/fixtures/auth/auth-account3.json',
};

// Login fallback when a saved storage state doesn't restore the session.
// account2 = auth-account2.json, account3 = auth-account3.json (see auth.setup.ts).
export const WORKFLOW_ACCOUNT_CREDENTIALS: Record<
  WorkflowAccount,
  { acsID: string; pw: string }
> = {
  account2: ingestion_account,
  account3: workflow_account,
};

// The ACS ID currently occupying a slot — a rotated one (active-accounts.json) or
// the test-config default. Stamped onto every entry written to msc-ids.json so a
// later reader can tell whose manuscripts those are. See WorkflowMscData.acsId.
/**
 * Voids one journal's slot on BOTH accounts, so downstream steps treat it as absent.
 *
 * Used when a step could not act on the manuscript it was given. `resolveOrSkip()`
 * already turns "no id for this slot" into a `test.skip()`, so voiding the slot is
 * what makes a DOWNSTREAM VERIFY skip in lockstep with the step that skipped — the
 * rule this file's own notes state ("when you make one step skip, make its
 * downstream verifies skip on the same condition"), and the half that was missing
 * when workflow-unsubmit started skipping JA: the step skipped, the dashboard job
 * still hunted the card, and failed after 7 attempts over 4 minutes.
 *
 * BOTH accounts, deliberately. Clearing only the acting account does NOT work:
 * `resolveWorkflowMscOrNull()` resolves account3-then-account2, so emptying
 * account3 just hands the verify account2's id instead — measured 2026-10-26,
 * the dashboard job fell straight through to `ja-2026-21326t` and went back to
 * grinding its retry loop. These steps process ONE manuscript per journal, so if
 * that one could not be processed the journal has nothing verified on EITHER
 * account; account2's entry was never acted on either. workflow-setup re-seeds
 * both from a live scan next run, so nothing is lost.
 *
 * Cross-job safe: workflow-spine uploads msc-ids.json as an artifact with
 * `if: always()` AFTER these steps run, so the dashboard jobs download the
 * voided file.
 */
export function voidSlotForJournal(journal: string, slot: WorkflowSlot): void {
  if (!fs.existsSync(MSC_IDS_PATH)) return;
  try {
    const raw = getMscRawData();
    const key = SLOT_MSC_KEY[slot];
    const cleared: string[] = [];

    for (const account of ['account3', 'account2'] as const) {
      const entry = raw[journal]?.[account] as Record<string, unknown> | undefined;
      if (entry && key in entry) {
        delete entry[key];
        cleared.push(`${account}.${key}`);
      }
    }
    if (!cleared.length) return;

    fs.writeFileSync(MSC_IDS_PATH, JSON.stringify(raw, null, 2));
    logger.warn(
      `[workflow] [${journal}] voided ${cleared.join(' + ')} — the step could not act on ` +
        'this journal, so its dashboard verify will skip instead of hunting a card that ' +
        'was never moved.',
    );
  } catch (err) {
    // Best effort: failing to void must not fail the step itself.
    logger.error(`[workflow] [${journal}] could not void ${slot} slot: ${String(err)}`);
  }
}

export function workflowAcsId(account: WorkflowAccount): string {
  return WORKFLOW_ACCOUNT_CREDENTIALS[account].acsID;
}

// Resolve the msc id for a journal/slot AND report which account owns it, so the
// caller can verify while signed in as that account. Preference (account3 first)
// mirrors getMscId / getMscRejectId. Returns null (no throw) when the journal has
// no entry, or no usable id for the slot — so callers can skip that journal rather
// than fail the whole run. Use resolveWorkflowMsc when a missing id IS a failure.
export function resolveWorkflowMscOrNull(
  journal: string,
  slot: WorkflowSlot = 'unsubmit',
): { mscId: string; title: string; account: WorkflowAccount } | null {
  const raw = getMscRawData();
  const entry = raw[journal];
  if (!entry) return null;

  const accounts: WorkflowAccount[] = ['account3', 'account2'];

  if (slot === 'revision') {
    // ONLY a real revisionMscId counts — same strictness as reject/transfer below.
    //
    // workflow-revision.ts resolves its own candidate live and overwrites
    // revisionMscId with what it processed (persistCandidates), so an absent value
    // means that journal had nothing under "Under Consideration" and the revision
    // step skipped it. Null routes into resolveOrSkip()'s test.skip().
    //
    // This used to fall through to `rejectMscId ?? mscId`, which silently handed
    // back the REJECT manuscript — genuinely in "Decision Made" because the reject
    // flow put it there — so workflow-revision-dashboard reported a pass for a
    // journal nobody had revised. Run 42606435494 (2026-11-09) scored 8/8 green
    // while am/es/se had no revision at all; see the dated gotcha in CLAUDE.md.
    for (const account of accounts) {
      const data = entry[account];
      if (data?.revisionMscId) return { mscId: data.revisionMscId, title: data.title, account };
    }
    return null;
  }

  if (slot === 'transfer') {
    // Only a real transferMscId counts — falling back to mscId/rejectMscId would hand
    // back a manuscript another flow already decisioned. Null lets the caller skip.
    for (const account of accounts) {
      const data = entry[account];
      if (data?.transferMscId) return { mscId: data.transferMscId, title: data.title, account };
    }
    return null;
  }

  for (const account of accounts) {
    const data = entry[account];
    if (!data) continue;
    // reject: ONLY a real rejectMscId, for the same reason getMscRejectId is strict
    // above — mscId is the unsubmit manuscript, already consumed by the time the
    // reject step runs. Skipping the journal beats rejecting the wrong manuscript.
    if (slot === 'reject') {
      if (data.rejectMscId) return { mscId: data.rejectMscId, title: data.title, account };
      continue;
    }
    // Only 'unsubmit' reaches here — reject/revision/transfer all returned above.
    if (data.mscId) return { mscId: data.mscId, title: data.title, account };
  }
  return null;
}

// Throwing wrapper around resolveWorkflowMscOrNull — for callers where a missing
// id is a genuine failure rather than a journal to skip.
export function resolveWorkflowMsc(
  journal: string,
  slot: WorkflowSlot = 'unsubmit',
): { mscId: string; title: string; account: WorkflowAccount } {
  const resolved = resolveWorkflowMscOrNull(journal, slot);
  if (!resolved) {
    throw new Error(
      `msc-ids.json: no ${slot} mscId for journal "${journal}" in account3 or account2`,
    );
  }
  return resolved;
}
