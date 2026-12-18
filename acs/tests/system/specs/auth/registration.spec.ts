import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'fs';
import { expect } from '@playwright/test';
import { test } from '../../fixtures/types/interfaces';
import type { AcsIdAccount, AcsIdPool } from '../../fixtures/types/acs-id-pool';
import { MY_AUTHOR } from '@/system/fixtures/config/authors';
// PARKED (2026-12-03) — see the affiliation step below.
// import { ORG_WARSAW } from '@/system/fixtures/config/organization';
import { LOCKS } from '@/system/constants/test-locks';
import { qaEmailFor } from '@/system/fixtures/config/test-config';

/**
 * Mints pool ACS IDs — the accounts `AccountSelfHeal` rotates to.
 *
 * Registration moved OFF the platform in the 2026-10-22 Auth0 migration: the
 * in-app form at `/app/login?state=register` is gone, and the login page's
 * "Create an account" link points at ACS's own SSO signup site. This spec now
 * drives that site directly at `AcsSignUpPage.URL`, which is the same form the
 * link lands on and one navigation cheaper. (To exercise the journey through
 * the login page instead, use `login.clickCreateAccount()`.)
 *
 * It is an on-demand tool (`npm run test:registration`), not part of any CI
 * project — `.github/workflows/acs.yml` never runs `--project=auth`.
 */
// Registering happens on ACS's site, so nothing brings the browser back to the
// app afterwards — unlike the old in-app form, which redirected to its own
// login on success. Go there explicitly before signing in.
const LOGIN_URL = 'https://publishprep.acs.org/app/login?code=1000';
const DASHBOARD_URL = 'https://publishprep.acs.org/app/dashboard';

const PASSWORD = process.env.PW!;

// PARKED (2026-12-03) — only used by the affiliation step, which is skipped.
// The organization every new account is affiliated to. Any name that resolves
// in the affiliation typeahead does — this one is already used by the author
// information specs, so it is known to resolve.
// const ORGANIZATION = ORG_WARSAW[0].affiliate[0];

// Retries for the registration step only — see the loop in the test.
const REGISTER_ATTEMPTS = 3;

interface PoolAccount {
  idPrefix: string;
  authFile: string;
  label: string;
}

// ACS caps the User Name (the ACS ID) at 16 characters.
const ACS_ID_MAX_LENGTH = 16;

// yymmdd for today, e.g. 2026-08-20 → "260820". Makes each ACS ID readable
// (which run/day it came from) while the trailing random number keeps it unique.
function todayStamp(): string {
  const now = new Date();
  return (
    String(now.getFullYear()).slice(-2) +
    String(now.getMonth() + 1).padStart(2, '0') +
    String(now.getDate()).padStart(2, '0')
  );
}

/**
 * Builds an ACS ID as `<prefix>_<yymmdd>_<random>`, filling whatever is left of
 * ACS's 16-char cap with random digits — 6 for a 2-char prefix, 4 for `base`.
 * The prefix drives the width rather than the id being a fixed shape, so adding
 * an account with a longer prefix can't silently produce an id the form rejects
 * (its character set is `/^[@a-zA-Z0-9._-]{4,16}$/`, and 16 is the hard limit).
 */
function buildAcsId(prefix: string): string {
  const stem = `${prefix}_${todayStamp()}_`;
  const digits = ACS_ID_MAX_LENGTH - stem.length;
  if (digits < 1) {
    throw new Error(
      `[registration] prefix "${prefix}" leaves no room for a random suffix — ` +
        `"${stem}" is already ${stem.length} of the ${ACS_ID_MAX_LENGTH} characters ACS allows.`,
    );
  }
  const random = String(Math.floor(Math.random() * 10 ** digits)).padStart(
    digits,
    '0',
  );
  return `${stem}${random}`;
}

/**
 * Appends one freshly registered account to its pool file — the single record
 * of a minted id. (It used to also leave a `//<acsId>` breadcrumb at the end of
 * test-config.ts; that duplicated the pool file and made every registration run
 * dirty a source file, so it was dropped.)
 *
 * The pool file is what `AccountSelfHeal` rotates through, so a malformed one
 * (e.g. a stray `//` comment — JSON has no comments) must not sink a
 * registration that already happened. Fall back to an empty pool, but copy the
 * unreadable file to `<name>.bak` first: silently rewriting it from scratch
 * throws every spare account away.
 */
function recordPoolAccount(
  account: PoolAccount,
  acsId: string,
  email: string,
): void {
  const acsIdFile = account.authFile.replace('.json', '-acsid.json');

  let existing: AcsIdPool = { accounts: [] };
  if (existsSync(acsIdFile)) {
    try {
      existing = JSON.parse(readFileSync(acsIdFile, 'utf-8'));
    } catch (parseError) {
      copyFileSync(acsIdFile, `${acsIdFile}.bak`);
      console.warn(
        `[registration] ${account.label}: ${acsIdFile} is not valid JSON — previous contents saved to ${acsIdFile}.bak, recreating it`,
        parseError,
      );
    }
  }

  const accounts: AcsIdAccount[] = Array.isArray(existing.accounts)
    ? existing.accounts
    : [];
  // The ACS ID and the email it was registered with are stored in one object,
  // so they can never drift apart. The email is derivable from the id today,
  // but accounts registered before this used a random generator and their
  // address was lost — so write it down rather than relying on the convention
  // holding forever.
  accounts.push({ acsId, email, used: false });
  writeFileSync(acsIdFile, `${JSON.stringify({ accounts }, null, 2)}\n`);
}

const ACCOUNTS: PoolAccount[] = [
  {
    // Account 1 has no pool today — it is read straight from `process.env.ACS`
    // and `AccountSelfHeal` does not cover it, so a replacement has to be
    // pointed at by hand (`.env` locally, the `ACS_ID` secret in CI). The pool
    // file is still written so the minted id is recorded rather than orphaned.
    idPrefix: 'base',
    authFile: 'tests/system/fixtures/auth/auth.json',
    label: 'Account 1 - Base',
  },
  {
    // 2-letter code so the generated ACS ID stays inside the 16-char cap.
    idPrefix: 'in',
    authFile: 'tests/system/fixtures/auth/auth-account2.json',
    label: 'Account 2 - Ingestion',
  },
  {
    idPrefix: 'wf',
    authFile: 'tests/system/fixtures/auth/auth-account3.json',
    label: 'Account 3 - Workflows',
  },
  {
    // The `explore-product` agent's own account. It is deliberately NOT a pool
    // account: nothing rotates to it and no suite shares it, so the explorer
    // can create and delete its own drafts without ever touching data the
    // nightly workflow chain depends on. Mint one with
    // `npm run test:registration -- -g "Explorer"`.
    idPrefix: 'xp',
    authFile: 'tests/system/fixtures/auth/auth-explore.json',
    label: 'Explorer - Agentic QE',
  },
];

test.describe('Registration', { lock: LOCKS.ACS_IDP }, () => {
  test.setTimeout(600_000); // registration retries + a sign-in, ~2 min each

  for (const account of ACCOUNTS) {
    test(`User can register and login - ${account.label}`, async ({
      pageManager,
    }) => {
      let registered = false;
      // Registering is the only step that costs an ACS ID, so it is the only
      // step that retries. Verifying the sign-in afterwards does NOT loop:
      // burning a fresh account per attempt is how a single broken step
      // leaves a trail of orphaned ids nothing has recorded.
      let acsId = '';
      let email = '';

      for (let attempt = 1; attempt <= REGISTER_ATTEMPTS; attempt++) {
        // e.g. wf_260820_267224 / base_261112_7150 — always 16 chars.
        acsId = buildAcsId(account.idPrefix);
        // Email maps 1:1 to the ACS ID → consistent, memorable, unique per run.
        email = qaEmailFor(acsId);

        try {
          // ACS refuses to create an account while an SSO session is live —
          // the form lands on "Cannot Create Account / You're already logged
          // in." instead. The project declares no storageState, but that is
          // not the same as being signed out. Confirmed live 2026-11-09.
          await pageManager.getPage().context().clearCookies();

          await pageManager.acsSignUpPage.register({
            email,
            acsId,
            firstName: MY_AUTHOR.firstName,
            lastName: MY_AUTHOR.lastName,
            password: PASSWORD,
          });

          console.log(
            `[registration] ${account.label}: registered ${acsId} (attempt ${attempt})`,
          );
          registered = true;
          break;
        } catch (error) {
          console.warn(
            `[registration] ${account.label}: attempt ${attempt} failed, retrying…`,
            error,
          );
        }
      }

      expect(
        registered,
        `[registration] ${account.label}: registration failed on every attempt — no account created (see the logged errors above)`,
      ).toBe(true);

      // Record the account BEFORE proving it can sign in. The id exists on the
      // IdP either way, and a pool file that doesn't know about it is an id
      // nobody can ever use or retire.
      recordPoolAccount(account, acsId, email);

      await pageManager.login.navigateTo(LOGIN_URL);
      await pageManager.login.loginAndVerifyDashboard(
        acsId,
        PASSWORD,
        DASHBOARD_URL,
      );

      // PARKED (2026-12-03) — the affiliation step is deliberately skipped.
      //
      // ACS's SSO signup form has no Organization block, so a brand-new account
      // arrives with no affiliation — and without one it cannot submit at all
      // (the submit POST answers "Submitting user is missing an affiliation.").
      // The app asks for it with a blocking modal on this first sign-in, and
      // `affiliations.addPrimaryAffiliationFromPrompt()` fills it — but its
      // "Update Profile" click HANGS (150s, `attempting click action` and no
      // return) and the save never reaches the backend: `users/search/email`
      // still reports `userAffiliations: []` for accounts a green run created.
      // See the 2026-11-23 gotchas. Until ACS fixes that save, attempting it
      // only turns a run that HAS minted an account into a red one.
      //
      // To re-enable: uncomment the call below and the `ORGANIZATION` const /
      // `ORG_WARSAW` import at the top of this file.
      //
      // await pageManager.affiliations.addPrimaryAffiliationFromPrompt(
      //   ORGANIZATION,
      // );
      console.warn(
        `[registration] ${account.label}: ${acsId} has NO affiliation — it can sign in but cannot submit. Add one by hand before using it.`,
      );

      mkdirSync('tests/system/fixtures/auth', { recursive: true });
      await pageManager
        .getPage()
        .context()
        .storageState({ path: account.authFile });

      console.log(`[registration] ${account.label}: saved → ${acsId}`);

    });
  }
});
