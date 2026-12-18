import { test } from '../../src/fixtures/base.fixture';

/**
 * Run this once per environment to save authentication state to .auth/state.json.
 * Other tests then skip the login form via dashboardPage.navigateWithAuth().
 *
 * To run:
 *   npm run auth:save           # staging / dev (per ENVIRONMENT in .env)
 *   npm run auth:save:prod      # prod
 */

test('save authentication state', async ({ loginPage }) => {
  test.setTimeout(5 * 60 * 1000); // room for up to 3 login retries against slow CI envs

  // loginAndSaveState retries the whole navigate→consent→sign-in→dashboard→save sequence,
  // so a single slow/flaky login on staging/dev/institution no longer wipes the suite.
  await loginPage.loginAndSaveState();

  console.log('✅ Run complete! You can now use navigateWithAuth() in other tests.');
});
