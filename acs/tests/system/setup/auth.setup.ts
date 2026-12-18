import { ingestion_account, workflow_account } from '../fixtures/config/test-config';
import { test as setup } from '../fixtures/types/interfaces';
import { AuthHelper } from '../helpers/AuthHelper';
import {
  selfHealAccount,
  SelfHealAccountKey,
} from '../helpers/AccountSelfHeal';
import { logger } from '../utils/logger.instance';
import { LOCKS } from '../constants/test-locks';

// Account 1 is the primary submission account — a plain login, no pool to heal
// from. Accounts 2 & 3 are shared automation accounts with an ACS ID pool
// (auth-<account>-acsid.json); each runs the pre-check self-heal so a broken
// account rotates to a fresh pool ID before the suite starts.
const primaryAccount = {
  username: process.env.ACS!,
  password: process.env.PW!,
  authFilePath: 'tests/system/fixtures/auth/auth.json',
};

const healingAccounts: {
  accountKey: SelfHealAccountKey;
  accountName: string;
  activeAcsId: string;
  password: string;
  authFilePath: string;
  poolFileName: string;
}[] = [
  {
    accountKey: 'account2',
    accountName: 'Account 2',
    activeAcsId: ingestion_account.acsID,
    password: ingestion_account.pw,
    authFilePath: 'tests/system/fixtures/auth/auth-account2.json',
    poolFileName: 'auth-account2-acsid.json',
  },
  {
    accountKey: 'account3',
    accountName: 'Account 3',
    activeAcsId: workflow_account.acsID,
    password: workflow_account.pw,
    authFilePath: 'tests/system/fixtures/auth/auth-account3.json',
    poolFileName: 'auth-account3-acsid.json',
  },
];

setup(`authenticate account 1 ${primaryAccount.username}`, { lock: LOCKS.ACS_IDP }, async ({
  pageManager,
  baseURL,
}) => {
  const authHelper = new AuthHelper(pageManager, baseURL!);
  await authHelper.authenticate({ ...primaryAccount, accountName: 'Account 1' });
  logger.warn(`[Account 1] Page URL after auth: ${pageManager.getPage().url()}`);
});

// The `explore-product` agent's own account. Deliberately a PLAIN login like
// account 1 and NOT a healing account: nothing should ever rotate it, because
// no pool backs it and the agent's whole safety model rests on it owning its
// data alone.
//
// Guarded on EXPLORE_ACS so CI, which does not set it, never pays for an extra
// login on the shared IdP lock. Same pattern as REVIEWER_ACS.
setup('authenticate the explorer account', { lock: LOCKS.ACS_IDP }, async ({
  pageManager,
  baseURL,
}) => {
  const username = process.env.EXPLORE_ACS;
  setup.skip(
    !username,
    'EXPLORE_ACS is not set — skipping the explore-product agent account.',
  );

  // Clear cookies FIRST. `Login.login()` returns early when the browser is
  // already signed in and never checks WHO it is signed in as, so any session
  // surviving into this context is silently saved under the explorer's name —
  // measured 2026-11-21, when auth-explore.json came back holding account 1's
  // identity. `AccountSelfHeal` does the same thing before every probe, which
  // is why accounts 2 and 3 were never affected.
  await pageManager.getPage().context().clearCookies();

  const authHelper = new AuthHelper(pageManager, baseURL!);
  await authHelper.authenticate({
    username: username!,
    password: process.env.PW!,
    authFilePath: 'tests/system/fixtures/auth/auth-explore.json',
    accountName: 'Explorer',
  });
  logger.warn(`[Explorer] Page URL after auth: ${pageManager.getPage().url()}`);
});

healingAccounts.forEach((account) => {
  setup(
    `pre-check + authenticate ${account.accountName} ${account.activeAcsId}`,
    { lock: LOCKS.ACS_IDP },
    async ({ pageManager, baseURL }) => {
      // The happy path (account healthy) finishes in ~30s. Rotation is rare but
      // slow — a broken login burns AuthHelper's ~4-min retry budget before we
      // move to the next pool candidate, so give the test plenty of room to try
      // alternates without the context being torn down mid-heal.
      setup.setTimeout(30 * 60 * 1000);

      const healthyAcsId = await selfHealAccount({
        pageManager,
        baseURL: baseURL!,
        ...account,
      });
      logger.warn(
        `[${account.accountName}] using ${healthyAcsId} — URL after auth: ${pageManager.getPage().url()}`,
      );
    },
  );
});
