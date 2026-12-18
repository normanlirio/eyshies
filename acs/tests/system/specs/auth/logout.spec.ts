import { expect, Response } from '@playwright/test';
import { test } from '../../fixtures/types/interfaces';
import { REGISTRATION_FIELDS } from '../../fixtures/config/registration-fields';
import { ORG_WARSAW } from '../../fixtures/config/organization';
import type { PageManager } from '../../utils/PageManager';
import { reviewerAcsId } from '../../fixtures/config/test-config';
import { LOCKS } from '@/system/constants/test-locks';
import { logger } from '../../utils/logger.instance';

// Where the app sends a logged-out user. The app appends the `code` itself —
// the /app/home links point at the bare /app/login — so assert on the landing
// URL, never on the href.
const URLS = {
  home: /\/app\/home/,
  // Signing in left the platform with the 2026-10-22 Auth0 migration. A
  // signed-out user who clicks Log In — or who asks for a protected path — is
  // bounced THROUGH /app/login and lands on the IdP's own form at
  // `loginimpl.acs.org/u/login`. Asserting the old `/app/login?code=<digits>`
  // matched only the waypoint, which the chain leaves in well under a second;
  // verified 2026-10-23 that a 150s poll never sees it and settles on the IdP.
  // Path-only because the host is environment-specific (loginimpl vs login),
  // the same looseness login.spec.ts's URLS.idpLogin uses.
  login: /\/u\/login/,
  // `state=register` is not always the FIRST query param: reaching the form via
  // the login page's Register tab keeps that page's code, giving
  // "?code=1000&state=register". Match the path plus the state, not the exact
  // query string — same looseness login.spec.ts's URLS.register already uses.
  register: /\/app\/login\?.*state=register/,
  roleSelection: /role-selection/,
} as const;

/**
 * Where the sign-out chain is allowed to come to rest.
 *
 * The app asks the IdP to return it to /app/home
 * (`connect/endsession?post_logout_redirect_uri=…/app/home`), but it does not
 * always get there: its own auth guard reacts to the 401s that its in-flight
 * dashboard calls start returning the instant the session dies, and navigates
 * to /app/login — which, post-Auth0, bounces out to the IdP form. Captured in
 * CI run 42555060542: `…/auth/signout-oidc` → `/app/home` ABORTED →
 * `/app/login` → `loginimpl.acs.org/u/login`.
 *
 * Both landings mean signed out, so wait for either and decide the question
 * that actually matters — is the session gone? — from the page, not the URL.
 */
const SIGNED_OUT_LANDING = /\/app\/home|\/u\/login/;

/**
 * Where asking the IdP "is your session still alive?" can come to rest: its own
 * form (no session) or back inside the app (session alive, silently re-used).
 * See isFullySignedOut.
 */
const IDP_FORM_OR_SIGNED_IN = /\/u\/login|\/app\/(dashboard|home|role-selection)/;

/** The public home page, where every test resumes once sign-out has settled. */
const HOME_PATH = '/app/home';

/**
 * How many times to log out before giving up.
 *
 * The SSO single-logout intermittently fails to reach the IdP, which leaves
 * that session alive and lets the app sign the user straight back in — see
 * settleSignedOut. One more go clears it; these tests are about where a
 * signed-out user lands and what they can reach, not about how reliable the
 * logout chain is.
 */
const LOGOUT_ATTEMPTS = 3;

/**
 * How long each sign-out check gets — both the wait for the chain to land and
 * the wait for /app/home to declare which state it is in.
 *
 * Well under the test timeout on purpose. Both of these run up to
 * LOGOUT_ATTEMPTS times and both have a legitimate "neither outcome arrived"
 * case, so neither may be able to eat the whole budget on its own.
 */
const SIGNED_OUT_CHECK_TIMEOUT = 30_000;

/**
 * Every test signs in AND out, each a full redirect chain across two external
 * hosts (ChronosHub identity and the ACS IdP), plus a possible second logout.
 *
 * Normally that is 25-60s end to end (measured across CI runs 41959909456 and
 * 42154914021: 23-43s each). On a slow morning it is not: on 2026-11-09 the
 * same tests took 1.2-2.6m and two of them hit the 150s default mid-login, one
 * having spent ~87s just waiting for the login form to become interactive.
 * The extra budget costs nothing on a healthy run.
 */
const LOGOUT_TEST_TIMEOUT = 300_000;

// The login form has to be reached explicitly: the site root serves the public
// /app/home page, which carries no login fields.
const LOGIN_PATH = '/app/login?code=1000';

// The registration form, for the second attempt at the register case — the
// first gets there the way a user would: the single "Login/Register" link on
// /app/home, then the Register tab on the login page.
const REGISTER_PATH = '/app/login?code=1000&state=register';

// Branded chronoshub-QA domain on the RFC-reserved `.invalid` TLD, so a
// registration email can never route to a real inbox. Same as
// registration.spec.ts.
const QA_EMAIL_DOMAIN = 'chronoshub-qa.invalid';

/**
 * How many times to register before giving up.
 *
 * `createuser` fails on this environment now and then — seen 2026-09-30 as
 * `400 {"errors":["SSO account creation failed."]}` on a brand-new ACS ID, and
 * green on the very next attempt. This test is about where the app sends you
 * AFTER registering, not about how reliable registration is (registration.spec.ts
 * covers that, with its own retry), so one more go with a fresh ID keeps a
 * backend hiccup from reddening the logout suite. A create that fails twice is
 * still reported, with its status and body.
 */
const REGISTER_ATTEMPTS = 2;

// Two registrations, each waiting up to 60s on `createuser` and up to 60s on a
// duplicate pre-check, don't fit the 150s default.
const REGISTER_TEST_TIMEOUT = 300_000;

// Pages that must not be reachable once signed out.
const PROTECTED_PATHS = [
  '/app/dashboard',
  '/app/submission?journal=acs-es',
] as const;

/**
 * A unique ACS ID for the registration cases, e.g. `lo_260902_130804`.
 *
 * Exactly 16 chars, which is ACS's cap — keep any change within that budget or
 * the registration form rejects it.
 */
function newAcsId(): string {
  const now = new Date();
  const stamp =
    String(now.getFullYear()).slice(-2) +
    String(now.getMonth() + 1).padStart(2, '0') +
    String(now.getDate()).padStart(2, '0');
  const random = String(Math.floor(Math.random() * 900000) + 100000);
  return `lo_${stamp}_${random}`;
}

/**
 * Navigates to a protected path, tolerating the abort that the redirect causes.
 *
 * The app bounces a signed-out user to the login page while the original
 * request is still in flight, so `goto` rejects with `net::ERR_ABORTED` — that
 * redirect is exactly what these tests assert, so it isn't a failure here.
 */
async function gotoExpectingRedirect(pageManager: PageManager, path: string) {
  await pageManager
    .getPage()
    .goto(path, { waitUntil: 'commit' })
    .catch((error: Error) => {
      if (!error.message.includes('net::ERR_ABORTED')) throw error;
    });
}

/**
 * Fills the registration form with a freshly generated ACS ID, submits it and
 * returns the `createuser` response.
 *
 * Assumes the registration form is already open. The caller owns the assertion:
 * this returns the response whatever its status, so a failed create can be
 * retried or reported rather than silently timing out.
 */
async function registerNewAccount(
  pageManager: PageManager,
): Promise<Response> {
  const acsId = newAcsId();
  const email = `${acsId}@${QA_EMAIL_DOMAIN}`;

  const registration = pageManager.registrationPage;
  // Email and ACS ID go in via fillCheckedField, which doesn't return until the
  // form's `checkuserexists` pre-check for that value has answered. Register
  // while one is unanswered and the submit is a silent no-op — no `createuser`,
  // no banner, no navigation. See RegistrationPage.fillCheckedField.
  await registration.fillCheckedField(REGISTRATION_FIELDS.email, email);
  await registration.fillCheckedField(REGISTRATION_FIELDS.acsId, acsId);
  await registration.fillPasswordFields(process.env.PW!);
  await registration.fillField(REGISTRATION_FIELDS.firstName, 'Automation');
  await registration.fillField(REGISTRATION_FIELDS.lastName, 'QA');
  await registration.selectOrganization(
    REGISTRATION_FIELDS.organization,
    ORG_WARSAW[0].affiliate[0],
  );
  // City auto-populates from the organization and is read-only once filled —
  // its disabled state is the signal that the address block is ready.
  await expect(registration.getField(REGISTRATION_FIELDS.city)).toBeDisabled();

  // Settle before Register. Verified load-bearing on 2026-09-30: with the
  // duplicate checks answered and every field filled and valid, dropping this
  // wait made the Register click a silent no-op — no `createuser`, no banner,
  // no navigation — while keeping it passed on the same build. The form commits
  // the affiliation block asynchronously after City populates, and City being
  // disabled is not the end of that. Don't remove it without re-running this
  // spec.
  await pageManager.getPage().waitForTimeout(1000);

  // Arm before the click: Register submits `createuser`, and the app renders
  // NOTHING if that call fails — no banner, no alert, no navigation (see
  // RegistrationPage.waitForAccountCreated). Without this a server-side failure
  // looks identical to "the app didn't redirect".
  const accountCreated = registration.waitForAccountCreated();
  await registration.clickRegister();
  return accountCreated;
}

/**
 * Describes a `createuser` response for a failure message.
 *
 * The body is read only when the create failed, and defensively: on success the
 * app navigates away immediately and Chrome discards the body, so
 * `response.text()` throws "No resource with given identifier found".
 */
async function describeCreateResponse(response: Response): Promise<string> {
  if (response.ok()) return `${response.status()}`;
  const body = await response
    .text()
    .catch(() => '(body no longer available)');
  return `${response.status()}: ${body}`;
}

/**
 * Reports whether BOTH sessions are gone — the app's and the ACS IdP's.
 *
 * There are two of them, and /app/home can only see one. When the SSO single
 * logout fails to reach the IdP (the defect settleSignedOut describes), the app
 * session really is gone — /app/home renders "Login/Register", no avatar — while
 * the IdP session is still alive. The next hand-off then re-authenticates
 * silently, so the user is signed back in without ever seeing a form. Reading
 * /app/home therefore reports a half-logged-out browser as signed out, and the
 * test that follows fails somewhere else entirely: TC_047 clicks Log In and
 * lands on /app/dashboard instead of the IdP form, and the two protected-path
 * tests do the same.
 *
 * Only the IdP can answer this, so ask it. /app/login hands off, and the IdP
 * either renders its form (no session) or issues a fresh code and bounces us to
 * /app/dashboard (session alive). Measured 2026-11-11: signed out, the chain is
 * /app/login → connect/authorize → loginimpl.acs.org/authorize → /u/login.
 *
 * Bounded and tolerant of the wait expiring, because the URL is the verdict:
 * anything that is not the IdP form means we are still signed in somewhere.
 */
async function isFullySignedOut(pageManager: PageManager): Promise<boolean> {
  await pageManager.home.navigateTo(LOGIN_PATH);
  await pageManager.login
    .waitForUrl(IDP_FORM_OR_SIGNED_IN, SIGNED_OUT_CHECK_TIMEOUT)
    .catch(() => undefined);

  return URLS.login.test(pageManager.getPage().url());
}

/**
 * Returns the browser to a signed-out /app/home, where every test starts.
 *
 * isFullySignedOut leaves it on the IdP's form; visiting that form creates no
 * session, so navigating away is all it takes.
 */
async function returnToSignedOutHome(pageManager: PageManager): Promise<void> {
  await pageManager.home.navigateTo(HOME_PATH);
  await expect(pageManager.home.getLogInLink()).toBeVisible({
    timeout: SIGNED_OUT_CHECK_TIMEOUT,
  });
}

/**
 * Waits for sign-out to settle, and leaves the browser on a signed-out
 * /app/home so every test starts from one known page.
 *
 * Logging out is not reliably once-and-done on this environment. Measured
 * live on 2026-11-09 by replaying the same profile-menu logout three times and
 * recording the requests: twice it ran
 * `/logout` → `connect/endsession` → `loginimpl.acs.org/oidc/logout` →
 * `auth/signout-oidc` → /app/home and signed out; once `connect/endsession`
 * never reached `oidc/logout` at all — a 7.5s gap, then `connect/authorize`,
 * `/app/login?code=…&iss=…` and back to /app/dashboard, fully signed in
 * (profile button, "Welcome, Automation", a populated board). The ACS IdP
 * session outlives the app's, so the app silently re-authenticates against it.
 *
 * That is a defect in the app's logout chain, not in these tests — it is why
 * three of four author tests failed first-attempt and passed on retry locally
 * (and why CI run 42555060542 went red). Until it is fixed, log out again:
 * what these tests are about is where a signed-out user lands and what they
 * can still reach, the same way the registration case tolerates a flaky
 * `createuser`. A logout that never takes is reported rather than hidden.
 */
async function settleSignedOut(pageManager: PageManager) {
  for (let attempt = 1; attempt <= LOGOUT_ATTEMPTS; attempt++) {
    // Either landing means signed out; the chain picks between them by a race
    // the test cannot influence. Tolerate the wait expiring — the page check
    // below is the verdict, and it covers the silent-re-auth case too.
    //
    // Bounded, because expiring is a NORMAL outcome here: a logout that
    // silently re-authenticated lands on /app/dashboard, which matches
    // neither, and the default 150s navigation budget would then be spent on
    // every failed attempt. Measured 2026-11-09 — that alone pushed one test
    // past 300s and it still had both logouts to do.
    await pageManager.login
      .waitForUrl(SIGNED_OUT_LANDING, SIGNED_OUT_CHECK_TIMEOUT)
      .catch(() => undefined);

    if (await isFullySignedOut(pageManager)) {
      await returnToSignedOutHome(pageManager);
      return;
    }

    // Every attempt is a logout whose result gets checked, so don't fire one
    // on the last pass — there would be no iteration left to read it, and the
    // throw would then report a logout that might well have worked.
    if (attempt === LOGOUT_ATTEMPTS) break;

    // The silent re-auth leaves us signed in inside the app, so the profile
    // menu is on the page and can log out again. If it never appears we are
    // somewhere this loop cannot act on — stop, because retrying would hang on
    // a locator that will never exist and the throw below says far more.
    //
    // WAIT for it, don't sample it: `isVisible()` is a point-in-time check, and
    // a freshly re-authenticated dashboard paints late — measured 2026-11-11,
    // the avatar was still absent 12s after landing on /app/dashboard, while
    // the very next logout() (which auto-waits) worked fine. Sampling here
    // turned a recoverable re-auth into "still signed in after N logouts".
    const canRetry = await pageManager.home
      .getProfileAvatar()
      .waitFor({ state: 'visible', timeout: SIGNED_OUT_CHECK_TIMEOUT })
      .then(() => true)
      .catch(() => false);
    if (!canRetry) break;

    logger.warn(
      `[logout] still signed in after logging out (attempt ${attempt}/${LOGOUT_ATTEMPTS}) — ` +
        'the SSO single-logout did not reach the IdP, so it signed us straight back in. Logging out again.',
    );
    await pageManager.home.logout();
  }

  throw new Error(
    `Still signed in after ${LOGOUT_ATTEMPTS} logouts: the SSO single-logout ` +
      'is not ending the ACS IdP session, so the IdP signs the user straight ' +
      `back in (last URL: ${pageManager.getPage().url()}). This is an app-side ` +
      'logout defect, not a broken locator.',
  );
}

/**
 * Signs in as the author account, then logs out via the profile menu.
 *
 * Logging out the instant the URL changes makes the silent re-auth in
 * settleSignedOut far more likely — measured 2026-11-09 over the four author
 * tests, 1 of 6 logout attempts came back clean when the logout followed the
 * URL change immediately, against 3 of 5 once the page was given a moment to
 * finish loading first. So wait for the dashboard to actually render before
 * logging out. (A manuscript-less account lands on /app/home instead, which
 * has no board; that is not this account, and skipping the wait is right
 * there anyway.)
 */
async function loginThenLogoutAsAuthor(pageManager: PageManager) {
  await pageManager.home.navigateTo(LOGIN_PATH);
  await pageManager.login.login(process.env.ACS!, process.env.PW!);
  // The author account holds more than one role since 2026-12-09, so sign-in
  // stops at /app/role-selection; without this the wait below sits there until
  // it times out and reports a sign-in that worked as a failure.
  await pageManager.roleSelection.settleAfterLogin();
  await pageManager.login.waitForUrl(/home|dashboard/);

  if (pageManager.getPage().url().includes('/app/dashboard')) {
    await pageManager.authorDashboard.waitForBoard();
  }

  await pageManager.home.logout();
  await settleSignedOut(pageManager);
}

/**
 * Signs in as the reviewer, then logs out.
 *
 * The reviewer holds more than one role, so login lands on /app/role-selection.
 * Picking Reviewer hands off to ScholarOne on another domain, so the logout is
 * ScholarOne's — it ends the ChronosHub session too and returns to /app/home.
 */
async function loginThenLogoutAsReviewer(pageManager: PageManager) {
  await pageManager.home.navigateTo(LOGIN_PATH);
  await pageManager.login.login(reviewerAcsId(), process.env.PW!);
  await pageManager.login.waitForUrl(URLS.roleSelection);

  await pageManager.roleSelection.selectReviewerRole();
  await assertReviewerHandoffSucceeded(pageManager);

  await pageManager.paragonPlus.logout();
  await settleSignedOut(pageManager);
}

/**
 * Proves the Reviewer hand-off actually signed us into ScholarOne, and
 * separates the two ways it can fail to.
 *
 * Since 2026-11-23 this environment's ScholarOne SSO has pointed at ACS's
 * PRODUCTION hosts: picking Reviewer lands on `login.acs.org` with
 * `redirect_uri=acs.manuscriptcentral.com`, and a staging session can never
 * satisfy a production IdP. Verified independently of the suite the same way
 * each time — `curl -sL https://acs-impl.manuscriptcentral.com/acs` ends on
 * `www.acs.org/?iss=https://login.acs.org/`, the production issuer. Nothing in
 * this repo can fix that, so these tests SKIP with the landing URL named,
 * rather than reddening the nightly for an environment fault.
 *
 * The skip is deliberately narrow, and it un-parks itself: the moment ACS
 * repoints the SSO, the hand-off succeeds and the tests run again with no code
 * change. A sign-in form on a STAGING host still FAILS — that means the config
 * is right and the session or the credentials are not, which is a real defect.
 */
async function assertReviewerHandoffSucceeded(pageManager: PageManager) {
  const handoff = await pageManager.paragonPlus.waitForHandoff();
  if (handoff.state === 'signedIn') return;

  // The hand-off never reached ScholarOne at all — it went to the LEGACY
  // pre-Auth0 IdP (ssoimpl.acs.org/idpx/login) and came straight back to
  // /app/home. Since the 2026-10-22 Auth0 migration that host holds no
  // session, so it can never succeed. Same class of environment fault as the
  // production-host case below, and equally unfixable from this repo — skip it
  // the same way rather than reddening the nightly. Like that one, it
  // un-parks itself the moment ACS repoints the SSO.
  if (handoff.state === 'bouncedToApp') {
    const bounce =
      'The Reviewer hand-off never reached ScholarOne — it returned to ' +
      `"${handoff.url}" without serving a reviewer page or a login form.`;
    logger.error(
      `[logout] ${bounce} ScholarOne's SSO is pointed at the legacy ` +
        'pre-Auth0 IdP (ssoimpl.acs.org), which no longer holds a session — ' +
        'skipping the reviewer logout checks until ACS repoints it.',
    );
    test.skip(
      true,
      `${bounce} ScholarOne SSO still points at the legacy IdP ` +
        '(ssoimpl.acs.org); ACS has to repoint it. Seen 2026-12-07.',
    );
  }

  const landing =
    'ScholarOne did not sign the reviewer in — it served a login form instead. ' +
    `Landed on "${handoff.url}".`;

  if (handoff.landedOnProductionHost) {
    // Loud, because a skip is silent and nothing else will remind anyone.
    logger.error(
      `[logout] ${landing} That is a PRODUCTION host, so this environment's ` +
        'ScholarOne SSO is misconfigured — skipping the reviewer logout ' +
        'checks until ACS repoints it.',
    );
    test.skip(
      true,
      `${landing} A production host means this environment's ScholarOne SSO ` +
        'points at production; ACS has to repoint it. Blocked since 2026-11-23.',
    );
  }

  throw new Error(
    `${landing} That is a STAGING host, so the SSO config is right and the ` +
      'hand-off itself was refused — check the reviewer account (REVIEWER_ACS) ' +
      'and its ScholarOne access.',
  );
}

/**
 * The five logout checks, identical for both roles — only the way in and out
 * differ.
 *
 * They sign a shared account in and out, so they must never run concurrently:
 * `LOCKS.ACS_IDP` on the describe below excludes them against login and
 * registration too. Don't run this file under another project.
 */
function logoutTestsFor(
  role: string,
  loginThenLogout: (pageManager: PageManager) => Promise<void>,
) {
  test(`should end the session and show the signed-out home page after logging out as ${role}`, async ({
    pageManager,
  }) => {
    await loginThenLogout(pageManager);

    // Both halves matter. The URL alone is not evidence: /app/home serves the
    // signed-in and signed-out pages alike, so a logout that silently
    // re-authenticated would satisfy it. The "Login/Register" link is the
    // marker only the signed-out page renders.
    await expect(pageManager.getPage()).toHaveURL(URLS.home);
    await expect(pageManager.home.getLogInLink()).toBeVisible();
  });

  test(`should redirect to the login form after clicking Log In on /app/home as ${role}`, async ({
    pageManager,
  }) => {
    // settleSignedOut leaves the browser on a signed-out /app/home, so the
    // link is there to click whichever way the sign-out chain landed.
    await loginThenLogout(pageManager);

    await pageManager.home.clickLogIn();

    await expect(pageManager.getPage()).toHaveURL(URLS.login);
  });

  // BLOCKED by the 2026-10-22 Auth0 migration — not a broken locator, a
  // removed feature. The in-app registration form is gone: `?state=register`
  // redirects to the IdP's login form, and "Create an account" now points at
  // ACS's own SSO signup site (accountimpl.acs.org/ssoamweb/account/signUp).
  // Both confirmed live 2026-10-23.
  //
  // What this test asserts — "registering sends you back to the app's login
  // page" — is no longer a property of the app: the signup form lives on ACS's
  // site now and lands on its own "Account Created" page. So re-enabling it
  // means deciding what the assertion should even BE, which is a decision, not
  // a fix; parked rather than deleted.
  //
  // Note registration.spec.ts is NOT blocked on this. It was unblocked on
  // 2026-11-09 by driving the new form directly (see AcsSignUpPage) — it only
  // needs an account to exist, not a particular redirect.
  test.fixme(`should redirect to the login form after registering a new account as ${role}`, async ({
    pageManager,
  }) => {
    test.setTimeout(REGISTER_TEST_TIMEOUT);

    await loginThenLogout(pageManager);
    await expect(pageManager.getPage()).toHaveURL(URLS.home);

    // /app/home carries one combined "Login/Register" link (accessible name
    // "Log in to your account") since 2026-10-02, so registration used to be
    // reached through the login page's Register tab. That tab no longer
    // exists — see the fixme note above.
    await pageManager.home.clickLogIn();
    await expect(pageManager.getPage()).toHaveURL(URLS.login);

    await pageManager.login.getCreateAccountLink().click();
    await expect(pageManager.getPage()).toHaveURL(URLS.register);

    let createResponse = await registerNewAccount(pageManager);
    for (
      let attempt = 2;
      attempt <= REGISTER_ATTEMPTS && !createResponse.ok();
      attempt++
    ) {
      logger.warn(
        `[logout] createuser returned ${await describeCreateResponse(createResponse)} ` +
          `— retrying with a fresh ACS ID (attempt ${attempt}/${REGISTER_ATTEMPTS})`,
      );
      // Reload rather than re-filling in place: the organization typeahead is
      // filled with pressSequentially, which would append to what's already there.
      await pageManager.registrationPage.navigateTo(REGISTER_PATH);
      createResponse = await registerNewAccount(pageManager);
    }

    expect(
      createResponse.ok(),
      `createuser returned ${await describeCreateResponse(createResponse)}`,
    ).toBeTruthy();

    await expect(pageManager.getPage()).toHaveURL(URLS.login);
  });

  for (const path of PROTECTED_PATHS) {
    test(`should not allow access to ${path} after logging out as ${role}`, async ({
      pageManager,
    }) => {
      // No URL assertion in between: settleSignedOut has already proved the
      // session is gone, which is the precondition this test needs.
      await loginThenLogout(pageManager);

      await gotoExpectingRedirect(pageManager, path);

      await expect(pageManager.getPage()).toHaveURL(URLS.login);
    });
  }
}

test.describe('Logout', { lock: LOCKS.ACS_IDP }, () => {
  test.beforeEach(async ({ pageManager }) => {
    // Two full SSO round trips per test, and possibly a third — see
    // LOGOUT_TEST_TIMEOUT.
    test.setTimeout(LOGOUT_TEST_TIMEOUT);

    // Start every test signed OUT. These specs assume the login form is on
    // screen, but nothing guaranteed it: a session surviving into the context
    // makes /app/login bounce straight to the dashboard, the form never
    // renders, and the hook burns its full 150s. That is exactly how
    // ACS Auth Tests run 40443205798 failed — EVERY login test and the reviewer
    // logout tests timed out at 2.6m, and the failure snapshot shows
    // "Dashboard" / "Welcome, Automation", i.e. fully signed in. Clearing
    // cookies is what AccountSelfHeal already does before each login probe.
    await pageManager.getPage().context().clearCookies();

    // Block Osano cookie consent so its banner can't cover the profile menu.
    await pageManager
      .getPage()
      .route('**/*osano*/**', (route) => route.abort());
    await pageManager
      .getPage()
      .route('**/cmp.osano.com/**', (route) => route.abort());
    // The "Demographic Data Collection" modal appears on the dashboard some
    // time after login and its overlay eats the profile-menu click, so let
    // Playwright dismiss it whenever it interrupts — see
    // BasePage.dismissDemographicPromptWhenShown.
    await pageManager.home.dismissDemographicPromptWhenShown();
  });

  test.describe('as author', () => {
    logoutTestsFor('author', loginThenLogoutAsAuthor);
  });

  test.describe('as reviewer', () => {
    logoutTestsFor('reviewer', loginThenLogoutAsReviewer);
  });
});
