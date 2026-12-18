import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { AuthHelper } from './AuthHelper';
import { MSC_IDS_PATH, type WorkflowJournalEntry } from './workflow.data';
import { PageManager } from '../utils/PageManager';
import { ManuscriptTableHeaders } from '../fixtures/types/enums';
import { APP_PATHS } from '../fixtures/journal-config/journal-configs';
import { logger } from '../utils/logger.instance';
import type {
  AcsIdAccount,
  AcsIdPool,
} from '../fixtures/types/acs-id-pool';

// ── Account self-heal (pre-check) ────────────────────────────────────────────
// Before the suite runs, confirm a shared automation account is "fine". If it
// isn't, rotate to the next unused ACS ID from that account's pool file
// (auth-<account>-acsid.json), re-verify, and record the swap so every
// downstream reader uses the healthy account.
//
// "Fine" means it can log in, its Author Dashboard loads, AND it hasn't lost the
// manuscripts it is on record as owning. Those are the rotation triggers.
//
// The dashboard shapes, as the team reads them (see historyIntact):
//
//   HEALTHY   no manuscripts in any lane — a fresh account, nothing to lose.
//   HEALTHY   anything in Decision Made / Preparing to Publish / Published, or
//             a REGISTERED manuscript in Under Consideration — it has got work
//             past draft. "Registered" matters: a card sits in Under
//             Consideration reading "Awaiting Manuscript ID" until Scholar1
//             assigns one, every scan skips it, and the chain keys on msc ids,
//             so a lane of nothing but placeholders proves nothing. See
//             hasUsableSubmittedManuscripts (2026-12-16).
//   BROKEN    it holds manuscripts but EVERY one sits in "Awaiting Submission",
//             and it is on record as having owned submitted ones. The submitted
//             lanes didn't empty by being processed; the account lost them.
//
// That last line is the one to be careful with. A check on the bare SHAPE
// ("Awaiting Submission populated, Under Consideration empty") was tried, drained
// the pool, and was removed on 2026-08-18 — an unseeded account looks exactly like
// that. What makes it a fault here is the second half: this ACS ID is recorded in
// msc-ids.json as having owned submitted manuscripts and can no longer find them.
// Never condemn on the shape alone, and note the record is matched on the ACS ID,
// not the account2/account3 SLOT — the slot outlives its occupant.

const AUTH_DIR = join(__dirname, '../fixtures/auth');
const ACTIVE_ACCOUNTS_PATH = join(AUTH_DIR, 'active-accounts.json');

export type SelfHealAccountKey = 'account2' | 'account3';

interface SelfHealParams {
  pageManager: PageManager;
  baseURL: string;
  accountKey: SelfHealAccountKey;
  accountName: string; // human label, e.g. "Account 2"
  activeAcsId: string; // currently-configured ACS ID (from test-config)
  password: string;
  authFilePath: string; // storage-state file to write, e.g. auth-account2.json
  poolFileName: string; // e.g. auth-account2-acsid.json
}

/**
 * The order to try ACS IDs in: start at the pool's `'current'` entry, then walk
 * *down* the file to the next `false` (free) ones, wrapping round to any free
 * entries above it as a last resort.
 *
 * Always NEAREST-FIRST in both directions — a broken `'current'` rotates to the
 * closest healthy account, not an arbitrary one. Downwards that is plain file
 * order; the wrap-around above `'current'` is therefore walked back UP towards
 * it, so distance from `'current'` only ever increases.
 *
 * Pool files are append-ordered — newly registered IDs land at the bottom — so
 * walking down from `'current'` reaches the freshest accounts first, and the
 * nearest-first wrap keeps that property going the other way too (an entry just
 * above `'current'` is newer than one at the top of the file), while the older
 * free entries stay reachable instead of being dropped.
 *
 * `true` (retired) entries are never candidates. The configured ACS ID
 * (active-accounts.json, else the test-config default) only leads when the pool
 * has no `'current'` marker yet — the marker is the record of what actually
 * worked last, so it wins when the two disagree.
 */
export function candidateOrder(
  pool: AcsIdAccount[],
  activeAcsId: string,
): string[] {
  const currentIndex = pool.findIndex((account) => account.used === 'current');

  const freeBetween = (from: number, to: number): string[] =>
    pool
      .slice(from, to)
      .filter((account) => account.used === false)
      .map((account) => account.acsId);

  const ordered = [
    currentIndex === -1 ? activeAcsId : pool[currentIndex].acsId,
    ...freeBetween(currentIndex + 1, pool.length),
    // Reversed: nearest-first going back up, rather than from the top of the file.
    ...freeBetween(0, Math.max(currentIndex, 0)).reverse(),
  ];

  // Never probe the same ACS ID twice — a dead one costs a login attempt each.
  return [...new Set(ordered)];
}

export function readPool(poolPath: string): AcsIdAccount[] {
  try {
    const data: AcsIdPool = JSON.parse(readFileSync(poolPath, 'utf-8'));
    return Array.isArray(data?.accounts) ? data.accounts : [];
  } catch {
    return [];
  }
}

/**
 * One pool file's ACS IDs in self-heal order: `'current'` first, then free ones.
 * Retired IDs left out. Exported for the profile-name sweep.
 */
export function poolCandidates(
  poolFileName: string,
  activeAcsId: string,
): string[] {
  return candidateOrder(readPool(join(AUTH_DIR, poolFileName)), activeAcsId);
}

// Keep the pool file's `used` flags honest: healthy -> 'current', rotated-away
// and previously-'current' -> true. Written every run, not just on a swap, so
// the file always names the account in play on its own.
function markPoolStatus(
  poolPath: string,
  { current, retired }: { current: string; retired?: string },
): void {
  try {
    const data: AcsIdPool = JSON.parse(readFileSync(poolPath, 'utf-8'));
    if (!Array.isArray(data?.accounts)) return;
    for (const account of data.accounts) {
      if (account.acsId === current) {
        account.used = 'current';
      } else if (account.acsId === retired || account.used === 'current') {
        account.used = true;
      }
    }
    writeFileSync(poolPath, `${JSON.stringify(data, null, 2)}\n`);
  } catch {
    logger.warn(`[self-heal] could not update ${poolPath}`);
  }
}

// Persist the chosen ACS ID so test-config (and thus every downstream reader)
// resolves the healthy account on the next import / in downstream CI jobs.
function persistActiveAccount(key: SelfHealAccountKey, acsId: string): void {
  let current: Record<string, string> = {};
  if (existsSync(ACTIVE_ACCOUNTS_PATH)) {
    try {
      current = JSON.parse(readFileSync(ACTIVE_ACCOUNTS_PATH, 'utf-8')) ?? {};
    } catch {
      current = {};
    }
  }
  current[key] = acsId;
  writeFileSync(ACTIVE_ACCOUNTS_PATH, `${JSON.stringify(current, null, 2)}\n`);
}

// Record a rotation for CI visibility (surfaced in the Slack notification). Only
// written when an actual swap happens — one file per account so a concurrent
// account2/account3 heal can't clobber the other. Rides each workflow's
// auth-state artifact so the notify-slack job can read it back.
function writeRotationRecord(
  key: SelfHealAccountKey,
  accountName: string,
  from: string,
  to: string,
): void {
  const path = join(AUTH_DIR, `rotation-${key}.json`);
  try {
    writeFileSync(path, `${JSON.stringify({ accountName, from, to }, null, 2)}\n`);
  } catch {
    logger.warn(`[self-heal] could not write rotation record ${path}`);
  }
}

// Retirement is permanent (markPoolIdUsed), so the dashboard check must not
// condemn an account on one bad reading. Unlike a dead ACS ID — which is
// rejected deterministically at login — a dashboard that hasn't painted yet is a
// TIMING failure: this dashboard can carry hundreds of manuscript cards and has
// been seen taking over a minute to render (the same slow paint that makes the
// "Under Consideration" scan come up empty). A single 60s wait therefore retires
// healthy accounts on a slow day and drains the pool for no reason.
const DASHBOARD_RENDER_ATTEMPTS = 3;
const DASHBOARD_RENDER_TIMEOUT_MS = 60_000;

// Confirm the dashboard shell renders, reloading between attempts. The login has
// already proved the session is valid by this point, so a miss here is about the
// page painting, not the account — hence the retries.
async function dashboardRenders(
  params: SelfHealParams,
  acsId: string,
): Promise<boolean> {
  const { pageManager, accountName } = params;

  for (let attempt = 1; attempt <= DASHBOARD_RENDER_ATTEMPTS; attempt++) {
    await pageManager.authorDashboard.navigateTo(APP_PATHS.DASHBOARD);

    const rendered = await pageManager.authorDashboard
      .getStartSubmissionBtn()
      .waitFor({ state: 'visible', timeout: DASHBOARD_RENDER_TIMEOUT_MS })
      .then(() => true)
      .catch(() => false);

    if (rendered) {
      if (attempt > 1) {
        logger.warn(
          `[self-heal] ${accountName}: "${acsId}" dashboard rendered on attempt ` +
            `${attempt}/${DASHBOARD_RENDER_ATTEMPTS} — slow paint, not a broken account.`,
        );
      }
      return true;
    }

    logger.warn(
      `[self-heal] ${accountName}: "${acsId}" dashboard did not render within ` +
        `${DASHBOARD_RENDER_TIMEOUT_MS / 1000}s (attempt ${attempt}/${DASHBOARD_RENDER_ATTEMPTS})`,
    );
  }

  return false;
}

// ── Lost-history check ──────────────────────────────────────────────────────
// An account can authenticate, paint its dashboard, and still be unusable: seen
// 2026-09-11, when account3 (workflow883846) logged in fine but every manuscript
// it owned the day before had vanished — "Under Consideration", "Decision Made",
// "Preparing to Publish" and "Published" all read 0, with only that day's drafts
// left under "Awaiting Submission". The workflow chain then failed at
// workflow-setup with nothing to act on, and self-heal had called the account
// healthy.
//
// The signal is NOT bare emptiness — that's the trigger removed on 2026-08-18 for
// draining the pool. It's emptiness on an account that is ON RECORD as owning
// manuscripts: msc-ids.json holds a title per journal for the account, so if not
// one of them can still be found anywhere on the dashboard, that account has lost
// its history. Both conditions must hold before we condemn, because retirement is
// permanent.
//
// CRITICAL: this check runs ONLY on the account that is currently in use (the
// first candidate). msc-ids.json records manuscripts per account SLOT
// ("account3"), not per ACS ID, so a replacement ACS ID pulled from the pool is
// measured against the manuscripts of the account it is replacing — which it has
// never owned and is expected to be empty of. Running the check on rotation
// candidates would therefore condemn every fresh ID in turn and drain the pool,
// the exact 2026-08-18 failure in a new disguise. A replacement only has to be
// functional; seeding it is workflow-submissions' job.
const HISTORY_PROBE_LIMIT = 4; // recorded titles to search before giving up
const HISTORY_PROBE_TIMEOUT_MS = 15_000;

// Lanes a manuscript sits in once it has been submitted. A healthy account that
// has ever got a manuscript past draft shows a non-zero count in at least one.
const SUBMITTED_LANES = [
  ManuscriptTableHeaders.UNDER_CONSIDERATION,
  ManuscriptTableHeaders.DECISION_MANE,
  ManuscriptTableHeaders.PREPARING_TO_PUBLISH,
  ManuscriptTableHeaders.PUBLISHED,
] as const;

// The titles msc-ids.json records for THIS ACS ID. Match on the `acsId` stamp,
// never the slot alone: a slot outlives its occupant, so an entry written by a
// different ACS ID is not evidence THIS one lost anything. Counting those is
// what condemned freshly-rotated-in accounts and retired a good ID every run.
function recordedTitles(
  accountKey: SelfHealAccountKey,
  acsId: string,
): string[] {
  if (!existsSync(MSC_IDS_PATH)) return [];
  try {
    const raw: Record<string, WorkflowJournalEntry> = JSON.parse(
      readFileSync(MSC_IDS_PATH, 'utf-8'),
    );
    return Object.values(raw)
      .map((entry) => entry[accountKey])
      .filter((entry) => entry?.acsId === acsId)
      .map((entry) => entry?.title)
      .filter((title): title is string => !!title?.trim());
  } catch {
    return [];
  }
}

// Drop a rotated-away slot's entries: they belong to the retired ACS ID, and
// leaving them would send unsubmit/reject/revision hunting for manuscripts
// nobody in this run can see. workflow-setup rescans and reseeds right after.
function clearSlotMscIds(accountKey: SelfHealAccountKey, accountName: string): void {
  if (!existsSync(MSC_IDS_PATH)) return;
  try {
    const raw: Record<string, WorkflowJournalEntry> = JSON.parse(
      readFileSync(MSC_IDS_PATH, 'utf-8'),
    );

    const cleared = Object.keys(raw).filter((journal) => raw[journal]?.[accountKey]);
    for (const journal of cleared) {
      delete raw[journal][accountKey];
      // A journal with neither account left is just noise — drop the whole entry.
      if (!raw[journal].account2 && !raw[journal].account3) delete raw[journal];
    }

    writeFileSync(MSC_IDS_PATH, `${JSON.stringify(raw, null, 2)}\n`);
    logger.warn(
      `[self-heal] ${accountName}: cleared ${accountKey} msc-ids for ${cleared.length} journal(s) ` +
        `(${cleared.join(', ') || 'none'}) — they belong to the retired account. workflow-setup will reseed.`,
    );
  } catch {
    logger.warn(`[self-heal] ${accountName}: could not clear ${accountKey} entries in ${MSC_IDS_PATH}`);
  }
}

// One lane's count. An unreadable count reads as "populated" so a dashboard we
// couldn't read never condemns the account.
async function laneCount(
  params: SelfHealParams,
  lane: ManuscriptTableHeaders,
): Promise<number> {
  const count = await params.pageManager.authorDashboard
    .getColumnCount(lane)
    .catch(() => '1');
  return Number.parseInt(count.trim(), 10) || 0;
}

// True when any lane shows a submitted manuscript — i.e. something got past draft.
async function hasSubmittedManuscripts(params: SelfHealParams): Promise<boolean> {
  for (const lane of SUBMITTED_LANES) {
    if ((await laneCount(params, lane)) > 0) return true;
  }
  return false;
}

// True when the account holds a manuscript in ANY lane, drafts included.
async function hasAnyManuscripts(params: SelfHealParams): Promise<boolean> {
  if (await hasSubmittedManuscripts(params)) return true;
  return (await laneCount(params, ManuscriptTableHeaders.AWAITING_SUBMISSION)) > 0;
}

/**
 * True when a submitted lane holds a manuscript the chain could actually USE.
 *
 * Deliberately stricter than `hasSubmittedManuscripts()`, and only for the
 * health verdict. "Under Consideration" is the one lane a card enters BEFORE
 * Scholar1 assigns its msc id — until then it reads "Awaiting Manuscript ID",
 * every scan skips it, and the whole chain keys on msc ids, so a lane of nothing
 * but placeholders is not evidence anything got past draft.
 *
 * Measured 2026-12-16 on account3 `wf_261121_705297`: 29 cards under
 * consideration, every one "Awaiting Manuscript ID" and FIVE DAYS old, its last
 * real ids dated 1210 and none of its 8 recorded titles findable anywhere on the
 * dashboard. `historyIntact()` returned healthy on its first line for four
 * consecutive nights while workflow-setup read `account3: 0/8` every one of them.
 *
 * This only ever moves an account PAST the short-circuit and into the history
 * check below — which still clears it when nothing is on record against this ACS
 * ID, or when any recorded manuscript can still be found. A freshly-seeded
 * account whose cards have not registered yet therefore stays healthy, which is
 * the 2026-08-18 pool-drain guard doing its job.
 *
 * An unreadable lane reads as usable, so a dashboard we could not measure never
 * condemns the account.
 */
async function hasUsableSubmittedManuscripts(params: SelfHealParams): Promise<boolean> {
  for (const lane of SUBMITTED_LANES) {
    if ((await laneCount(params, lane)) === 0) continue;
    if (lane !== ManuscriptTableHeaders.UNDER_CONSIDERATION) return true;

    const shape = await params.pageManager.authorDashboard
      .describeUnderConsideration()
      .catch(() => null);
    if (!shape || shape.registered > 0) return true;

    logger.warn(
      `[self-heal] ${params.accountName}: "Under Consideration" holds ${shape.cards} card(s) but none ` +
        'carries an msc id — Scholar1 has not registered them, so they do not count as work past ' +
        'draft. Checking whether this account still holds what it owned.',
    );
  }
  return false;
}

// Search the dashboard for each recorded title until one turns up. A hit proves
// the account still holds what it owned, whichever lane the manuscript is in now.
async function anyRecordedManuscriptFound(
  params: SelfHealParams,
  titles: string[],
): Promise<boolean> {
  const { pageManager, accountName } = params;

  for (const title of titles.slice(0, HISTORY_PROBE_LIMIT)) {
    await pageManager.authorDashboard.searchManuscript(title);
    const found = await pageManager.authorDashboard
      .getManuscriptCardByTitle(title)
      .first()
      .waitFor({ state: 'visible', timeout: HISTORY_PROBE_TIMEOUT_MS })
      .then(() => true)
      .catch(() => false);

    if (found) return true;
    logger.warn(`[self-heal] ${accountName}: recorded manuscript "${title}" not found`);
  }
  return false;
}

// Has this account kept the manuscripts it is on record as owning? Only ever
// returns false when it has a record AND no submitted manuscript in any lane AND
// none of the recorded titles can be found — see the note above.
async function historyIntact(
  params: SelfHealParams,
  acsId: string,
): Promise<boolean> {
  const { accountKey, accountName } = params;

  // Healthy: something has made it past draft AND is usable — see
  // hasUsableSubmittedManuscripts for why an unregistered card does not count.
  if (await hasUsableSubmittedManuscripts(params)) return true;

  // What this ACS ID is on record as having owned. Resolved BEFORE the
  // empty-account branch below, because it is the only thing that separates a
  // brand-new account from a WIPED one — they are identical by lane counts.
  const titles = recordedTitles(accountKey, acsId);

  // Holds nothing at all, in any lane.
  if (!(await hasAnyManuscripts(params))) {
    // Genuinely fresh: nothing on record either, so there was nothing to lose.
    if (!titles.length) {
      logger.warn(
        `[self-heal] ${accountName}: "${acsId}" holds no manuscripts at all — a fresh account, ` +
          'nothing to have lost.',
      );
      return true;
    }

    // WIPED. On record as owning manuscripts, yet every lane reads 0 — worse
    // than the drafts-only shape below, because not even the drafts survived.
    // This branch exists because the old code returned "fresh account, healthy"
    // here and self-heal never rotated: measured 2026-10-27 on
    // wf_260909_267581, which submitted 8 manuscripts successfully at 07:05 and
    // reported 0 in every lane at 07:35, with all four dashboard APIs returning
    // 200 (so not the token-scope 403, and not a render problem — the data is
    // genuinely gone). workflow-setup then read `account3: 0/8` and the whole
    // chain fell through to account2, every run.
    logger.warn(
      `[self-heal] ${accountName}: "${acsId}" LOST EVERYTHING — it is on record as owning ` +
        `${titles.length} manuscript(s) (stamped with this ACS ID in msc-ids.json) but every lane ` +
        'reads 0, drafts included. It still logs in, so this is not a dead ACS ID; the account is ' +
        'unusable for the workflow chain. Rotating.',
    );
    return false;
  }

  // Everything it holds is stuck in "Awaiting Submission". That is the broken
  // shape — but only for an account on record as having owned submitted
  // manuscripts. One that was never seeded is just unseeded, not broken.
  if (!titles.length) {
    logger.warn(
      `[self-heal] ${accountName}: "${acsId}" has only "Awaiting Submission" drafts, but no manuscripts ` +
        'recorded against it in msc-ids.json — never seeded rather than broken, skipping the history check.',
    );
    return true;
  }

  if (await anyRecordedManuscriptFound(params, titles)) return true;

  logger.warn(
    `[self-heal] ${accountName}: "${acsId}" LOST ITS HISTORY — nothing it holds has got past draft in a ` +
      'usable way (every submitted lane reads 0, or "Under Consideration" holds only cards Scholar1 has ' +
      `never registered), and none of its ${Math.min(titles.length, HISTORY_PROBE_LIMIT)} recorded ` +
      'msc-ids.json manuscripts are on its dashboard. It can still log in, so this is not a dead ACS ID; ' +
      'the account is unusable for the workflow chain. Rotating.',
  );
  return false;
}

// Authenticate as one ACS ID and confirm the dashboard actually loads. Saves the
// storage state on success (that's the state the suite reuses). Returns false on
// any failure instead of throwing, so the caller can try the next candidate.
/**
 * Retries allowed for the account already in use before it is retired.
 *
 * One is deliberate: enough to ride out a transient IdP rejection, cheap enough
 * (~1 extra minute, for ONE account) that a genuinely dead ID still fails fast.
 * Spare candidates stay at 0 — see authenticateAndVerify.
 */
const IN_USE_LOGIN_RETRIES = 1;

async function authenticateAndVerify(
  params: SelfHealParams,
  acsId: string,
  { checkHistory, loginRetries }: { checkHistory: boolean; loginRetries: number },
): Promise<boolean> {
  const { pageManager, baseURL, accountName, password, authFilePath } = params;
  try {
    // Start each attempt from a clean session so a prior failed login can't leak.
    await pageManager.getPage().context().clearCookies();

    const authHelper = new AuthHelper(pageManager, baseURL);
    // Retries are set by the caller, and the two cases are NOT the same:
    //   - PROBING a spare (0): a dead ACS ID is rejected deterministically (the
    //     IdP authenticates it, then the app bounces straight back to
    //     /app/login), so re-trying burns ~4 extra minutes per candidate.
    //   - The account ALREADY IN USE (>0): it is known-good and carries this
    //     slot's seeded manuscripts, so losing it to one transient IdP blip is
    //     far more expensive than a retry. CI run 40242896198 (2026-10-25) did
    //     exactly that — account 3 got a single "Incorrect user name or
    //     password", was retired, had its msc-ids cleared for all 8 journals,
    //     and rotated to an empty replacement; the same ACS ID signed in fine
    //     locally minutes later.
    // authenticate() throws when the login doesn't land on a dashboard, so a
    // failed probe never saves a signed-out storage state.
    await authHelper.authenticate({
      username: acsId,
      password,
      authFilePath,
      accountName,
      loginRetries,
    });

    // Health check, part 1 — FUNCTIONAL: the dashboard shell renders solely for a
    // valid session, so login + this button being visible clears the session.
    // Column *shape* is still not a trigger on its own: a healthy workflow account
    // legitimately sits with manuscripts under "Awaiting Submission" and nothing
    // under "Under Consideration" (drafts waiting for workflow-setup to submit
    // them), and rotating on that drained the pool. Part 2 (historyIntact, below)
    // is what catches an account that renders but has lost its manuscripts.
    // A dashboard that won't paint is NOT a rotation trigger. authenticate()
    // above already throws unless the login lands on a dashboard, so the session
    // is proven by the time we get here; this check only says whether the SPA
    // finished rendering, and on a heavy account it demonstrably doesn't in time
    // (see DASHBOARD_RENDER_ATTEMPTS). Condemning on it retired a healthy account
    // — workflow883846, 2026-09-07 — and retirement is permanent, so the pool
    // pays for every false positive. Log it and let historyIntact decide whether
    // the account is actually usable.
    if (!(await dashboardRenders(params, acsId))) {
      logger.warn(
        `[self-heal] ${accountName}: "${acsId}" dashboard did not render after ` +
          `${DASHBOARD_RENDER_ATTEMPTS} attempts — NOT rotating on that alone, since the ` +
          'login succeeded. Falling through to the history check.',
      );
    }

    // Functional but hollow is still broken: the dashboard renders for an account
    // that has lost every manuscript it owned. Only meaningful for the account in
    // use — see the CRITICAL note above historyIntact for why replacements skip it.
    if (checkHistory && !(await historyIntact(params, acsId))) return false;

    return true;
  } catch (error) {
    // Only the login can throw here (dashboardRenders reports via its return
    // value), so this branch means the ACS ID itself couldn't sign in.
    const message = error instanceof Error ? error.message : String(error);
    logger.warn(`[self-heal] ${accountName}: "${acsId}" failed to log in — ${message}`);
    return false;
  }
}

/**
 * Verify the configured account, self-healing to a fresh pool ACS ID if it's
 * broken. Returns the ACS ID that ended up healthy (already logged in, with its
 * storage state saved). Throws only if no account in the pool is usable.
 */
export async function selfHealAccount(params: SelfHealParams): Promise<string> {
  const { accountKey, accountName, activeAcsId, poolFileName } = params;
  const poolPath = join(AUTH_DIR, poolFileName);

  // Start at the pool's 'current' account, then the free ones after it.
  const candidates = candidateOrder(readPool(poolPath), activeAcsId);

  for (const candidate of candidates) {
    // History only counts for the account in use (candidates[0]); a replacement is
    // expected to be empty. See the CRITICAL note above historyIntact.
    const inUse = candidate === candidates[0];
    const healthy = await authenticateAndVerify(params, candidate, {
      checkHistory: inUse,
      // Only the in-use account gets a second chance — see authenticateAndVerify.
      loginRetries: inUse ? IN_USE_LOGIN_RETRIES : 0,
    });
    if (!healthy) continue;

    if (candidate === activeAcsId) {
      markPoolStatus(poolPath, { current: candidate });
      logger.warn(`[self-heal] ${accountName}: "${candidate}" is healthy — no change.`);
      return candidate;
    }

    // We're on a different ACS ID than the config named. Either the pool's
    // 'current' marker disagreed with active-accounts.json and we started there
    // (nothing was broken — just realign the config), or the starting account
    // failed its health check and we rotated past it (retire it).
    const rotated = candidate !== candidates[0];
    // Only on a real rotation. A realignment keeps the same account, so its
    // recorded manuscripts are still its own.
    if (rotated) clearSlotMscIds(accountKey, accountName);
    persistActiveAccount(accountKey, candidate);
    markPoolStatus(
      poolPath,
      rotated ? { current: candidate, retired: activeAcsId } : { current: candidate },
    );
    writeRotationRecord(accountKey, accountName, activeAcsId, candidate);
    logger.warn(
      rotated
        ? `[self-heal] ${accountName}: SWAPPED account — "${activeAcsId}" was not usable, now using "${candidate}". ` +
            `Recorded in active-accounts.json; retired "${activeAcsId}" in ${poolFileName}.`
        : `[self-heal] ${accountName}: using "${candidate}" — the 'current' account in ${poolFileName}, ` +
            `not the configured "${activeAcsId}". Realigned active-accounts.json.`,
    );
    return candidate;
  }

  throw new Error(
    `[self-heal] ${accountName}: no usable ACS ID — "${activeAcsId}" and every unused entry in ${poolFileName} failed to log in.`,
  );
}
