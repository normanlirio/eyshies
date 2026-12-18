import { Page, Locator } from '@playwright/test';
import { BaseAuth } from './BaseAuth';
import { logger } from '../../utils/logger.instance';

/**
 * The ACS sign-in form.
 *
 * ACS migrated the IdP to **Auth0 Universal Login** on 2026-10-22, so this is
 * no longer the ChronosHub form it used to be. Navigating to
 * `/app/login?code=1000` paints the ChronosHub shell for a moment and then
 * redirects to `loginimpl.acs.org/u/login` — a different host, different
 * markup, different error messages. Every locator below is Auth0's.
 *
 * Two consequences worth knowing before you edit this file:
 *
 * - **The form is not on the app's host.** A failed sign-in leaves the browser
 *   on `loginimpl.acs.org`, NOT on `/app/login?code=1001` the way the old form
 *   did. Assertions about "still on the login page" must target the IdP.
 * - **Registration has left the platform.** `?state=register` now redirects to
 *   this same Auth0 form, and "Create an account" points at ACS's own SSO site
 *   (`accountimpl.acs.org/ssoamweb/account/signUp`). There is no in-app
 *   registration form any more — see `getCreateAccountLink()`.
 *
 * Production (`publish.acs.org`) had NOT migrated as of 2026-10-23 and still
 * serves the legacy `#loginId` form; this page object targets the new one.
 */
export default class Login extends BaseAuth {
  private static readonly SELECTORS = {
    // Auth0 ids. These are stable, unlike the ChronosHub register form's
    // auto-generated numeric ids (see the 2026-09-01 gotcha).
    usernameInput: '#username',
    passwordInput: '#password',
    // name="ulp-remember-me"; the id is the stable handle.
    rememberMeCheckbox: '#remember-me',
  } as const;

  private static readonly ERROR_MSG_SELECTORS = {
    usernameRequired: '#error-cs-username-required',
    passwordRequired: '#error-cs-password-required',
    usernamePattern: '#error-cs-pattern-mismatch',
    passwordTooWeak: '#error-cs-password-password-too-weak',
    // The rejected-credentials banner. Auth0 reports this at the top of the
    // form rather than against a field, which is the opposite of what the old
    // ChronosHub form did.
    authFailedBanner: '#prompt-alert',
  } as const;

  // Where the app puts you once a session exists. Kept here rather than in the
  // specs so the page object can tell "signed in" from "needs to sign in".
  // role-selection belongs here even though it is not a dashboard: it is a
  // THIRD terminal landing for a sign-in that worked. A multi-role account
  // stops there, which matches neither branch of waitForFormOrSession's race —
  // so the race never settled and login() threw a raw 60s `waitForURL` timeout
  // from a sign-in that had actually succeeded. AuthHelper clears the screen;
  // all this regex has to do is let the race finish (2026-12-06).
  private static readonly SIGNED_IN_URL = /\/app\/(home|dashboard|role-selection)/;

  private static readonly NAMES = {
    // There are TWO `button[type="submit"]` in this form, both reading "Log In"
    // — a 13px one marked aria-hidden and the real 52px one. A CSS selector
    // matches both and throws strict mode; the role engine ignores the
    // aria-hidden twin because it is not in the accessibility tree, so this
    // resolves to exactly one element. Verified live 2026-10-23.
    logIn: 'Log In',
    // Matched loosely: the accessible names come from aria-labels that read
    // nothing like the visible text ("Forgot User Name or Password?" /
    // "Create an account"), so a regex survives ACS tweaking the wording.
    forgotPassword: /forgot your username or password/i,
    createAccount: /create a new acs account/i,
  } as const;

  /**
   * The messages the form renders, as the strings Auth0 actually ships.
   *
   * All four field messages are **pre-rendered in the DOM and hidden** until
   * the form has something to complain about — the same trap the ChronosHub
   * login, register, File Upload and Details & Comments forms all set. Assert
   * `toBeVisible()`; asserting the text is present passes against a hidden node
   * and proves nothing.
   */
  static readonly ERROR_TEXT = {
    usernameRequired: 'Username is required',
    passwordRequired: 'Password is required',
    // Rejected credentials — one message for both "no such user" and "wrong
    // password", so a test can no longer tell those apart.
    loginFailed: 'Incorrect user name or password. Please try again',
  } as const;

  private readonly usernameInput: Locator;
  private readonly passwordInput: Locator;
  private readonly _signInButton: Locator;

  private readonly usernameError: Locator;
  private readonly passwordError: Locator;
  private readonly authFailedBanner: Locator;

  private readonly forgotPasswordLink: Locator;
  private readonly createAccountLink: Locator;
  private readonly rememberMeCheckbox: Locator;

  constructor(page: Page) {
    super(page);
    this.usernameInput = page.locator(Login.SELECTORS.usernameInput);
    this.passwordInput = page.locator(Login.SELECTORS.passwordInput);
    this.rememberMeCheckbox = page.locator(
      Login.SELECTORS.rememberMeCheckbox,
    );

    this._signInButton = page.getByRole('button', { name: Login.NAMES.logIn });

    this.usernameError = page.locator(
      Login.ERROR_MSG_SELECTORS.usernameRequired,
    );
    this.passwordError = page.locator(
      Login.ERROR_MSG_SELECTORS.passwordRequired,
    );
    this.authFailedBanner = page.locator(
      Login.ERROR_MSG_SELECTORS.authFailedBanner,
    );

    this.forgotPasswordLink = page.getByRole('link', {
      name: Login.NAMES.forgotPassword,
    });
    this.createAccountLink = page.getByRole('link', {
      name: Login.NAMES.createAccount,
    });
  }

  // Getters - validation messages
  getAcsIdError() {
    return this.usernameError;
  }

  getPasswordError() {
    return this.passwordError;
  }

  /** The rejected-credentials banner, e.g. a wrong password or unknown user. */
  getAuthFailedBanner() {
    return this.authFailedBanner;
  }

  getForgotPasswordLink() {
    return this.forgotPasswordLink;
  }

  /**
   * The "Create an account" link.
   *
   * It leaves the platform for ACS's own SSO signup site — there is no in-app
   * registration form behind it any more. `clickCreateAccount()` follows it;
   * `AcsSignUpPage` drives the form it lands on.
   */
  getCreateAccountLink() {
    return this.createAccountLink;
  }

  get signInButton() {
    return this._signInButton;
  }

  getRememberMeCheckbox() {
    return this.rememberMeCheckbox;
  }

  // Actions - Primary workflow
  async login(email: string, password: string) {
    // An existing IdP session means there is NO form to fill: /app/login
    // completes the OIDC round trip on its own and lands on /app/home. Waiting
    // for `#username` there blocks for the full timeout on a field that will
    // never render, failing a sign-in that actually succeeded — seen locally
    // 2026-10-26, with the call log showing `connect/authorize` →
    // `/app/login?code=…` → `/app/home` and no form in between.
    // `AuthHelper.isLoggedIn()` already counts /app/home as signed in, so
    // there is nothing left to do here.
    if ((await this.waitForFormOrSession()) === 'session') {
      logger.info(
        'Already signed in — the IdP completed the round trip with no login form.',
      );
      return;
    }
    await this.fillCredentials(email, password);
    await this.clickSignIn();
  }

  /**
   * Waits for whichever happens first: the login form rendering, or the page
   * landing already-signed-in.
   *
   * Both losers are swallowed — once the race is settled the other branch is
   * irrelevant, and an unawaited Playwright wait rejects when the test ends.
   */
  private async waitForFormOrSession(): Promise<'form' | 'session'> {
    const form = this.usernameInput
      .waitFor({ state: 'visible' })
      .then(() => 'form' as const);
    const session = this.page
      .waitForURL(Login.SIGNED_IN_URL)
      .then(() => 'session' as const);

    try {
      return await Promise.race([form, session]);
    } finally {
      void form.catch(() => {});
      void session.catch(() => {});
    }
  }

  /**
   * Fills both fields, then proves the text landed where it was aimed.
   *
   * `fill()` clears the field, focuses it, and inserts the text as keyboard
   * input — and that insert goes to whatever holds focus at that instant, not
   * to the element the locator resolved. Auth0 re-renders this form while it
   * hydrates, so focus can move between those two steps and the password is
   * then APPENDED TO THE USERNAME BOX, leaving the password empty. The form
   * answers "Password is required" and the run reports a sign-in that never
   * happened — nothing names the real cause.
   *
   * Seen twice in one `logout` run on 2026-10-23: the username field held
   * `baseqa362615Password12!` with an empty, invalid password field. It is a
   * race, so it is intermittent — the same code signed in cleanly 8/8 in the
   * `login` project and 3/3 in `setup-auth` that morning.
   *
   * Re-reading with `inputValue()` is deliberate: it does NOT auto-wait, so it
   * reports what is in the field right now rather than politely waiting for it
   * to become what we hoped.
   */
  private async fillCredentials(
    email: string,
    password: string,
    attempts = 3,
  ) {
    for (let attempt = 1; attempt <= attempts; attempt++) {
      await this.fillEmail(email);
      await this.fillPassword(password);

      const landed =
        (await this.usernameInput.inputValue()) === email &&
        (await this.passwordInput.inputValue()) === password;
      if (landed) return;

      logger.warn(
        '[login] the form re-rendered mid-fill and the credentials did not ' +
          `land (attempt ${attempt}/${attempts}) — retrying`,
      );
    }

    // Never include the password in this message — it goes to CI logs.
    throw new Error(
      `Could not fill the login form after ${attempts} attempts: the username ` +
        `field did not end up holding "${email}", or the password field was ` +
        'left empty. The form re-renders as it hydrates — see fillCredentials.',
    );
  }

  async loginAndVerifyDashboard(
    email: string,
    password: string,
    dashboardUrl: string,
    timeout = 60000,
  ) {
    await this.waitForLoginForm(timeout);
    await this.login(email, password);
    await this.page.waitForURL(`${dashboardUrl}**`, { timeout });
    logger.info(
      `Login successful — redirected to dashboard: ${this.page.url()}`,
    );
  }

  /**
   * Waits for the Auth0 form to be ready to type into.
   *
   * Navigating to `/app/login` lands on the app's own host first and only then
   * redirects to the IdP, so the fields are not there when `goto` resolves.
   * Playwright's auto-waiting covers that on its own, but calling this first
   * makes a redirect that never completes fail here — naming the login form —
   * rather than inside whichever `fill()` happened to run next.
   */
  async waitForLoginForm(timeout?: number) {
    // No default timeout on purpose. Everything else in this suite runs on the
    // config's 150s action/navigation budget, and `fill()` would auto-wait that
    // long on its own — so capping this wait tighter does not make the suite
    // faster, it just converts a slow sign-in into a hard failure. A 30s cap
    // here did exactly that in CI run 40242896198 (2026-10-25): the Auth0
    // redirect was slow, this threw at 30s, and the retry then lost the whole
    // 150s in `page.goto`. Callers that genuinely want a shorter budget pass
    // one explicitly.
    await this.usernameInput.waitFor({ state: 'visible', timeout });
  }

  /**
   * The IdP's reason for refusing a sign-in, or `null` if it isn't showing one.
   *
   * Lets a caller put the actual message ("Incorrect user name or password")
   * into its own failure instead of reporting a timeout three frames away —
   * the lesson from the 2026-10-15 Scholar1 outage and the 2026-10-22 Auth0
   * migration, both of which surfaced as broken locators.
   */
  async getAuthErrorText(): Promise<string | null> {
    const visible = await this.authFailedBanner
      .isVisible()
      .catch(() => false);
    if (!visible) return null;
    return (await this.authFailedBanner.textContent())?.trim() ?? null;
  }

  // Actions - Form interactions
  async fillEmail(email: string) {
    await this.usernameInput.fill(email);
  }

  async fillPassword(password: string) {
    await this.passwordInput.fill(password);
  }

  async clickSignIn() {
    await this.signInButton.click();
  }

  async clearForm() {
    await this.usernameInput.clear();
    await this.passwordInput.clear();
  }

  async checkRememberMe() {
    await this.rememberMeCheckbox.check();
  }

  async uncheckRememberMe() {
    await this.rememberMeCheckbox.uncheck();
  }

  async clickForgotPassword() {
    await this.forgotPasswordLink.click();
  }

  /**
   * Follows "Create an account" out to ACS's signup form.
   *
   * It is a plain cross-site link to
   * `accountimpl.acs.org/ssoamweb/account/signUp`, so this leaves the app
   * entirely — drive the form with `AcsSignUpPage` once it lands. Going
   * straight to `AcsSignUpPage.URL` is equivalent and one navigation cheaper;
   * use this when the journey through the login page is the point.
   */
  async clickCreateAccount() {
    await this.createAccountLink.click();
    await this.page.waitForURL(/\/ssoamweb\/account\/(do)?[sS]ignUp/);
  }
}
