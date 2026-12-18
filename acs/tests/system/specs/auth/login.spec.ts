import { expect } from '@playwright/test';
import { test } from '../../fixtures/types/interfaces';
import Login from '../../pages/auth/Login';
import { reviewerAcsId } from '../../fixtures/config/test-config';
import { LOCKS } from '@/system/constants/test-locks';

/**
 * The login form has to be reached explicitly, and it is no longer the app's.
 *
 * The site root redirects to the public /app/home page, which carries no login
 * fields at all. `code=1000` is the "you are signed out" code the app appends
 * itself. Since the 2026-10-22 Auth0 migration, /app/login paints the
 * ChronosHub shell for a beat and then redirects to the IdP's own form on
 * `loginimpl.acs.org/u/login` — so every assertion below about "still on the
 * login form" targets the IdP, not /app/login.
 */
const LOGIN_PATH = '/app/login?code=1000';

// Signing in lands on /app/home, which has no "Start Submission" call to
// action — that lives on the author dashboard.
const DASHBOARD_PATH = '/app/dashboard';

const URLS = {
  // Post-login lands on /app/home for accounts with no manuscripts yet, or
  // straight on /app/dashboard for accounts that already have some.
  signedIn: /\/app\/(home|dashboard)/,
  // The Auth0 form. Matched on the path only: the host is environment-specific
  // (loginimpl vs login), the same reason the forgot-password check below
  // asserts a path rather than a full URL.
  idpLogin: /\/u\/login/,
  roleSelection: /role-selection/,
} as const;

/**
 * An ACS ID that was never registered, for the invalid-credentials case.
 *
 * Deliberately NOT a real account with a wrong password — repeated failures
 * against a shared account risk an IdP lockout that takes the suite down.
 */
const UNKNOWN_ACS_ID = 'qa_no_such_user';

/**
 * Login coverage for the ACS Publishing Center sign-in form.
 *
 * These sign shared accounts in, so they must never run next to the logout or
 * registration tests: `LOCKS.ACS_IDP` below excludes them within a run, and CI
 * runs login after logout across jobs.
 */
test.describe('Login', { lock: LOCKS.ACS_IDP }, () => {
  test.beforeEach(async ({ pageManager }) => {
    // Start every test signed OUT. These specs assume the login form is on
    // screen, but nothing guaranteed it: a session surviving into the context
    // makes /app/login bounce straight to the dashboard, the form never
    // renders, and the hook burns its full 150s. That is exactly how
    // ACS Auth Tests run 40443205798 failed — EVERY login test and the reviewer
    // logout tests timed out at 2.6m, and the failure snapshot shows
    // "Dashboard" / "Welcome, Automation", i.e. fully signed in. Clearing
    // cookies is what AccountSelfHeal already does before each login probe.
    await pageManager.getPage().context().clearCookies();

    // Block Osano cookie consent so its banner can't cover the form.
    await pageManager
      .getPage()
      .route('**/*osano*/**', (route) => route.abort());
    await pageManager
      .getPage()
      .route('**/cmp.osano.com/**', (route) => route.abort());

    await pageManager.login.navigateTo(LOGIN_PATH);
    await expect(pageManager.login.signInButton).toBeVisible();
  });

  test.describe('successful login', () => {
    test('User should be able to login successfully', async ({
      pageManager,
    }) => {
      await pageManager.login.login(process.env.ACS!, process.env.PW!);
      // The author account grew a SECOND ROLE on 2026-12-09, so sign-in now
      // stops at /app/role-selection for it as well. That is the account's
      // provisioning, not an app defect, and what this test is about is that
      // an author can sign in and reach their dashboard — so answer the
      // question and carry on. A single-role account never sees this.
      await pageManager.roleSelection.settleAfterLogin();

      // Assert on the URL rather than `waitForUrl`: sign-in bounces through the
      // IdP and back, and a pending waitForURL is aborted by those navigations
      // ("net::ERR_ABORTED; maybe frame was detached?"). A toHaveURL assertion
      // just polls until the chain settles.
      await expect(pageManager.getPage()).toHaveURL(URLS.signedIn);

      // Landing on a signed-in URL only proves the redirect happened. Open the
      // dashboard and look for its "Start Submission" call to action to prove
      // the session actually works — the same signal setup-auth's health check
      // uses (see AccountSelfHeal).
      await pageManager.authorDashboard.navigateTo(DASHBOARD_PATH);
      await expect(
        pageManager.authorDashboard.getStartSubmissionBtn(),
      ).toBeVisible();
    });

    // The reviewer ACS ID comes from REVIEWER_ACS (`.env` locally, the
    // ACS_REVIEWER_ID secret in CI) and shares the author account's password.
    // It holds more than one role, so sign-in stops at /app/role-selection
    // instead of going straight through to a dashboard.
    test('should land on role selection when logging in as reviewer', async ({
      pageManager,
    }) => {
      await pageManager.login.login(reviewerAcsId(), process.env.PW!);

      await expect(pageManager.getPage()).toHaveURL(URLS.roleSelection);
    });
  });

  test.describe('form validation', () => {
    test('should ask for an ACS ID when both fields are empty', async ({
      pageManager,
    }) => {
      await pageManager.login.clickSignIn();

      await expect(pageManager.login.getAcsIdError()).toBeVisible();
      await expect(pageManager.login.getAcsIdError()).toHaveText(
        Login.ERROR_TEXT.usernameRequired,
      );
      await expect(pageManager.getPage()).toHaveURL(URLS.idpLogin);
    });

    test('should ask for an ACS ID when only the password is filled', async ({
      pageManager,
    }) => {
      await pageManager.login.fillPassword(process.env.PW!);
      await pageManager.login.clickSignIn();

      await expect(pageManager.login.getAcsIdError()).toBeVisible();
      await expect(pageManager.login.getAcsIdError()).toHaveText(
        Login.ERROR_TEXT.usernameRequired,
      );
      await expect(pageManager.getPage()).toHaveURL(URLS.idpLogin);
    });

    test('should ask for a password when only the ACS ID is filled', async ({
      pageManager,
    }) => {
      await pageManager.login.fillEmail(UNKNOWN_ACS_ID);
      await pageManager.login.clickSignIn();

      await expect(pageManager.login.getPasswordError()).toBeVisible();
      await expect(pageManager.login.getPasswordError()).toHaveText(
        Login.ERROR_TEXT.passwordRequired,
      );
      await expect(pageManager.getPage()).toHaveURL(URLS.idpLogin);
    });

    test('should reject an ACS ID that is not registered', async ({
      pageManager,
    }) => {
      await pageManager.login.login(UNKNOWN_ACS_ID, 'not-a-real-password');

      // Auth0 reports a refused sign-in as a BANNER at the top of the form,
      // not against the username field the way the old ChronosHub form did —
      // and it uses one message for both "no such user" and "wrong password",
      // so this can no longer distinguish them. It appears only after a round
      // trip to the IdP, so it is slower than the client-side "required"
      // messages above.
      await expect(pageManager.login.getAuthFailedBanner()).toBeVisible();
      await expect(pageManager.login.getAuthFailedBanner()).toHaveText(
        Login.ERROR_TEXT.loginFailed,
      );
      await expect(pageManager.getPage()).toHaveURL(URLS.idpLogin);
    });
  });

  test.describe('page navigation', () => {
    // There is no in-app registration form any more. The Auth0 migration
    // replaced the Register tab with a link out to ACS's own SSO signup site,
    // and `/app/login?state=register` now redirects to this same login form
    // (both confirmed live 2026-10-23). Asserted by href rather than followed,
    // for the same reason as the forgot-password check below: it leaves the
    // platform, and following it would put a third-party signup page in the
    // middle of this suite.
    test('should point "Create an account" at the ACS account site', async ({
      pageManager,
    }) => {
      await expect(
        pageManager.login.getCreateAccountLink(),
      ).toHaveAttribute('href', /\/ssoamweb\/account\/signUp/);
    });

    test('should point "Forgot User Name or Password?" at the ACS account site', async ({
      pageManager,
    }) => {
      // Asserted by href rather than followed: the target is ACS's own SSO site
      // on a different domain, and its host differs per environment
      // (accountimpl vs account), so match the path only.
      await expect(
        pageManager.login.getForgotPasswordLink(),
      ).toHaveAttribute('href', /\/ssoamweb\/forgot\/password/);
    });
  });
});
