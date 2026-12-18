import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

// The pre-check self-heal (see auth.setup.ts → AccountSelfHeal) rotates a broken
// account to a fresh ACS ID from the pool and records the choice here. This file
// is the single source of truth for the two shared automation accounts, so every
// downstream reader (auth.setup, workflow.data, ACSTestHelper) picks up a
// rotation automatically. It rides along in the CI `auth-state` artifact, so the
// swap propagates to every downstream job too.
//
// Absent override file (fresh checkout, no rotation yet) → the hardcoded
// defaults below are used.
const ACTIVE_ACCOUNTS_OVERRIDE = join(
  __dirname,
  '../auth/active-accounts.json',
);

// Where each account's ACS ID actually came from, so a log line can say whether
// you're on a rotated ID or the hardcoded default. Filled in by activeAcsId().
const ACCOUNT_SOURCES: Record<'account2' | 'account3', string> = {
  account2: 'test-config default',
  account3: 'test-config default',
};

function activeAcsId(key: 'account2' | 'account3', fallback: string): string {
  try {
    if (existsSync(ACTIVE_ACCOUNTS_OVERRIDE)) {
      const data = JSON.parse(readFileSync(ACTIVE_ACCOUNTS_OVERRIDE, 'utf-8'));
      if (typeof data?.[key] === 'string' && data[key].trim()) {
        ACCOUNT_SOURCES[key] = 'active-accounts.json';
        return data[key].trim();
      }
    }
  } catch {
    // Malformed/unreadable override → fall back to the default below.
  }
  return fallback;
}

/**
 * Branded chronoshub-QA domain on the RFC-reserved `.invalid` TLD, so a
 * registration email can never route to (or clobber) a real inbox.
 *
 * Every pool account is minted with its ACS ID as the local part (see
 * registration.spec.ts, which is what creates them), so an account's address is
 * derivable from its id — which is how a test can look a REAL profile up
 * without hardcoding one that may be retired tomorrow. It lives here, beside
 * the accounts, so the minting side and the reading side cannot drift.
 */
export const QA_EMAIL_DOMAIN = 'chronoshub-qa.invalid';

export const qaEmailFor = (acsId: string): string =>
  `${acsId}@${QA_EMAIL_DOMAIN}`;

// Passwords come from process.env.PW — from .env (via dotenv-cli) locally and
// from the ACS_PW GitHub secret in CI. All three test accounts share this password.
//
// KEEP THESE DEFAULTS IN STEP WITH THE POOL FILES' 'current' MARKER.
// They are not decoration: CI checks out with no active-accounts.json, so until
// setup-auth writes one these defaults ARE the accounts every job uses. Drift
// here is silent — the marker wins once setup-auth has run, which is exactly
// what masks a stale default until some job reads the id before that (see the
// 2026-09-30 three-file entry in CLAUDE.md).
//
// Repointed 2026-12-09 to match the markers. account2's old default,
// in_261202_983712, is RETIRED: it signs in but returns to /app/role-selection
// on every guarded navigation, so it cannot hold a session (2026-12-06).
//
// account3 repointed again 2026-12-16. Its old default, wf_261121_705297, is
// RETIRED: Scholar1 stopped registering its submissions after 2026-12-10, so it
// accumulated 29 cards stuck at "Awaiting Manuscript ID" (five days old) while
// everything submitted from 12-12 never reached the dashboard at all, and all
// its recorded titles had gone. workflow-setup read `account3: 0/8` for four
// consecutive nights. See the 2026-12-16 entry in CLAUDE.md.
export const ingestion_account = {
  acsID: activeAcsId('account2', 'in_261203_890847'),
  pw: process.env.PW!,
};

export const workflow_account = {
  acsID: activeAcsId('account3', 'wf_261202_942434'),
  pw: process.env.PW!,
};

// The ChronosHub admin used by the affiliation → XML round-trip suite to read a
// submission's generated XML back (Submission Tools → "View Generated XML").
//
// It is NOT an author account: signing in lands on the admin area, not
// /app/dashboard, so it can't go through AuthHelper or carry a storage state
// minted by setup-auth. Override the id with ADMIN_ACS when the shared admin is
// rotated; the password is the same process.env.PW every other account uses.
export const admin_account = {
  acsID: process.env.ADMIN_ACS ?? 'BigTuna',
  pw: process.env.PW!,
};

export type AccountKey = 'account1' | 'account2' | 'account3';

export interface ResolvedAccount {
  key: AccountKey;
  acsID: string;
  /** Where the ACS ID came from — the rotation override, or the default here. */
  source: string;
}

/**
 * Which account a project runs as, from the storage-state file it points at.
 *
 * The file name doesn't say who is inside it — self-heal can rotate an account
 * mid-run — so resolve the ACS ID. Null for projects with no storage state.
 */
export function accountFromStorageState(
  storageState: unknown,
): ResolvedAccount | null {
  if (typeof storageState !== 'string') return null;

  if (storageState.endsWith('auth-account2.json')) {
    return {
      key: 'account2',
      acsID: ingestion_account.acsID,
      source: ACCOUNT_SOURCES.account2,
    };
  }
  if (storageState.endsWith('auth-account3.json')) {
    return {
      key: 'account3',
      acsID: workflow_account.acsID,
      source: ACCOUNT_SOURCES.account3,
    };
  }
  if (storageState.endsWith('auth.json')) {
    return {
      key: 'account1',
      acsID: process.env.ACS ?? '(ACS not set)',
      source: 'process.env.ACS',
    };
  }
  return null;
}

// ── Reviewer account ────────────────────────────────────────────────────────
// Holds more than one role, so its login stops at /app/role-selection rather
// than a dashboard — hence the isReviewerAccount branches. From
// process.env.REVIEWER_ACS (ACS_REVIEWER_ID in CI); shares process.env.PW.

/**
 * The reviewer ACS ID, for the specs that log in as it.
 *
 * A function rather than a const so a missing REVIEWER_ACS fails inside the
 * test that needs it, with a message saying what to set — reading it at import
 * time would instead break `playwright test --list` for the whole suite.
 */
export function reviewerAcsId(): string {
  const acsId = process.env.REVIEWER_ACS;
  if (!acsId) {
    throw new Error(
      'REVIEWER_ACS is not set — add it to .env locally, or set the ' +
        'ACS_REVIEWER_ID secret for this job in CI.',
    );
  }
  return acsId;
}

/**
 * True when `username` is the shared reviewer account.
 *
 * Never throws — suites that don't touch the reviewer needn't set REVIEWER_ACS.
 * The truthiness guard matters: unset, an undefined username would compare
 * equal and read as the reviewer.
 */
export function isReviewerAccount(username?: string): boolean {
  return !!process.env.REVIEWER_ACS && username === process.env.REVIEWER_ACS;
}
