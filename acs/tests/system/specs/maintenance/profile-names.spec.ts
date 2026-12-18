import { expect } from '@playwright/test';
import { test } from '../../fixtures/types/interfaces';
import { AuthHelper } from '../../helpers/AuthHelper';
import { poolCandidates } from '../../helpers/AccountSelfHeal';
import { MY_AUTHOR } from '../../fixtures/config/authors';
import {
  ingestion_account,
  workflow_account,
} from '../../fixtures/config/test-config';
import { LOCKS } from '../../constants/test-locks';
import { logger } from '../../utils/logger.instance';
import PageManager from '../../utils/PageManager';

/**
 * Maintenance sweep — reset every shared pool account's profile name to
 * "Automation QA".
 *
 * WHY: when ACS refreshes the staging database, the automation accounts come
 * back with whatever names that refresh restored. Specs that read the profile
 * name (the submission forms, the "Add Me as Author" regression, the Profile
 * regression) then fail on every account at once, and the fix is the same
 * clerical edit repeated per account.
 *
 * WHAT IT VISITS: the accounts in `auth-account2-acsid.json` and
 * `auth-account3-acsid.json` that self-heal could actually put into play —
 * the `'current'` one first, then the free (`used: false`) ones, in exactly the
 * order `candidateOrder()` walks them. Retired (`used: true`) IDs are skipped:
 * rotation never picks them again, and two of them are known-dead, so probing
 * them only burns a failed login each. Account 1 has no pool and is not swept.
 *
 * LOCAL ONLY, ON DEMAND: `npm run test:profile-names`, after a database refresh.
 * Deliberately not wired into CI — it is a login per account against the shared
 * IdP, which is the suite's serial bottleneck.
 *
 * An account whose name is already correct is left untouched (no edit, no save).
 * A login failure here is real signal: that ID is a rotation candidate self-heal
 * would pick and fail on, so retire it in the pool file.
 */

/** Signs into one pool account from a clean session. */
async function signIn(
  pageManager: PageManager,
  baseURL: string,
  acsId: string,
  pool: { accountName: string; password: string },
): Promise<void> {
  // Each sign-in starts from a clean session — a leftover cookie from the
  // previous account lands us on the wrong profile.
  await pageManager.getPage().context().clearCookies();

  const authHelper = new AuthHelper(pageManager, baseURL);
  await authHelper.authenticate({
    username: acsId,
    password: pool.password,
    authFilePath: SCRATCH_AUTH_PATH,
    accountName: `${pool.accountName} (${acsId})`,
    // Probing, not fighting a flaky login: a dead pool ID is rejected
    // deterministically, so one attempt (~45s) instead of four (~4min).
    loginRetries: 0,
    // A multi-role account whose role choice does not persist fails the
    // session proof — and those are exactly the accounts this sweep has to
    // reach. Profile.navigate() answers the role screen itself (see
    // RoleSelection.gotoAsAuthor), which is what makes that safe here.
    skipSessionProof: true,
  });
}

// Throwaway storage state. The sweep signs into accounts that are NOT the ones
// in play, so it must never write the shared auth-account<N>.json files that the
// rest of the suite reuses. test-results/ is gitignored.
const SCRATCH_AUTH_PATH = 'test-results/profile-names/auth.json';

const POOLS = [
  {
    accountName: 'Account 2',
    poolFileName: 'auth-account2-acsid.json',
    activeAcsId: ingestion_account.acsID,
    password: ingestion_account.pw,
  },
  {
    accountName: 'Account 3',
    poolFileName: 'auth-account3-acsid.json',
    activeAcsId: workflow_account.acsID,
    password: workflow_account.pw,
  },
] as const;

for (const pool of POOLS) {
  const acsIds = poolCandidates(pool.poolFileName, pool.activeAcsId);

  // Plain describe, NOT describe.serial: the project already pins workers: 1, so
  // the accounts are visited one at a time anyway, and a serial block would skip
  // every remaining account after the first dead ID — the opposite of what a
  // sweep is for. The IdP lock is per test here (a lock on a serial block would
  // hold for the whole block) and keeps a hand-run with more workers honest:
  // these accounts share one identity provider, so concurrent sign-ins pull the
  // session out from under each other (same rule as the login/logout suites).
  test.describe(
    `Profile names — ${pool.accountName} (${acsIds.length} accounts)`,
    { lock: LOCKS.ACS_IDP },
    () => {
      acsIds.forEach((acsId, index) => {
        test(`${pool.accountName} ${index + 1}/${acsIds.length}: "${acsId}" is named ${MY_AUTHOR.firstName} ${MY_AUTHOR.lastName}`, async ({
          pageManager,
          baseURL,
        }) => {
          // A login that has to be retried, plus the profile edit, outruns the
          // 150s default. Rotation-sized budget, same reasoning as auth.setup.
          test.setTimeout(6 * 60 * 1000);

          await test.step(`Sign in as ${acsId}`, async () => {
            await signIn(pageManager, baseURL!, acsId, pool);
          });

          await pageManager.profile.navigate();

          // Mode-aware: an account that has never had a name set opens the
          // Personal section in EDIT mode, where the read-only value this used
          // to read does not exist at all.
          const current = await pageManager.profile.readPersonalName();

          const alreadyNamed =
            current.firstName === MY_AUTHOR.firstName &&
            current.lastName === MY_AUTHOR.lastName;

          if (alreadyNamed) {
            logger.warn(
              `[profile-names] ${acsId}: already "${MY_AUTHOR.firstName} ${MY_AUTHOR.lastName}" — no change.`,
            );
            return;
          }

          await test.step('Set the name to Automation QA', async () => {
            logger.warn(
              `[profile-names] ${acsId}: renaming ` +
                `"${current.firstName} ${current.lastName}" → ` +
                `"${MY_AUTHOR.firstName} ${MY_AUTHOR.lastName}"`,
            );
            await pageManager.profile.changeName(
              MY_AUTHOR.firstName,
              MY_AUTHOR.lastName,
            );
          });

          // A FRESH SIGN-IN, not just a reload — that is the only check that
          // matches what this sweep is for. Every other suite reads the name
          // after logging in from scratch, and a rename can survive a
          // re-navigation inside the session it was made in and still be gone
          // at the next login (measured across accounts on 2026-12-08: the
          // sweep went green, and re-running it an hour later read every
          // original name back). Re-reading in the same session would make
          // this sweep report a success it has not achieved.
          await test.step('Verify the name survives a fresh sign-in', async () => {
            await signIn(pageManager, baseURL!, acsId, pool);
            await pageManager.profile.navigate();
            await expect
              .poll(() => pageManager.profile.readPersonalName(), {
                message:
                  `${acsId}: the profile name did not survive a fresh ` +
                  'sign-in — the app accepted the edit but the account still ' +
                  'reports its old name',
              })
              .toEqual({
                firstName: MY_AUTHOR.firstName,
                lastName: MY_AUTHOR.lastName,
              });
          });
        });
      });
    },
  );
}
