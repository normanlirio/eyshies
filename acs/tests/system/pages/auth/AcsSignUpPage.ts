import { Locator, Page } from '@playwright/test';
import { BaseAuth } from './BaseAuth';

/**
 * ACS's own "Create Your ACS ID" form, at
 * `accountimpl.acs.org/ssoamweb/account/doSignUp`.
 *
 * This is where registration lives since the 2026-10-22 Auth0 migration. The
 * in-app ChronosHub register form is gone — `/app/login?state=register` now
 * redirects to the IdP, and the login page's "Create an account" link points
 * out here. `RegistrationPage` still targets the OLD form and is still correct
 * for production (`publish.acs.org`), which had not migrated as of 2026-11-09;
 * this class is the staging/preprod path. Keep them separate.
 *
 * Three things to know before editing this file, all confirmed live 2026-11-09:
 *
 * - **The ACS ID is the "User Name" field** (`#userName`), not a field called
 *   ACS ID. 4-16 characters, matched server-side against
 *   `/^[@a-zA-Z0-9._-]{4,16}$/`.
 * - **The ids are server-rendered and stable** — this is a JSP form, not the
 *   old ChronosHub one whose numeric ids shifted on every load (2026-09-01).
 *   Target them directly.
 * - **The browser must be SIGNED OUT.** Submitting with a live ACS SSO session
 *   lands on `/ssoamweb/login/done/id=1` — "Cannot Create Account / You're
 *   already logged in." — instead of creating the account. Clear cookies
 *   before opening the form.
 */
export class AcsSignUpPage extends BaseAuth {
  /** The signup form, reachable directly — no need to go via the login page. */
  static readonly URL =
    'https://accountimpl.acs.org/ssoamweb/account/doSignUp';

  private static readonly SELECTORS = {
    email: '#email',
    firstName: '#firstName',
    lastName: '#lastName',
    // "User Name" on the form. This is the ACS ID.
    acsId: '#userName',
    password: '#passwordPwd',
    confirmPassword: '#confirmPassword',
    over18Yes: '#over18Yes',
    submit: '#submit_button',
    outcomeHeading: 'h1',
  } as const;

  /**
   * Every per-field message the form can raise, by the element that holds it.
   * Read together they say why a submit was refused — see `describeErrors`.
   * Note `#LastNameError`'s capital L: that is how the page spells it.
   */
  private static readonly ERROR_SELECTORS = [
    '#emailError',
    '#firstNameError',
    '#LastNameError',
    '#userNameError',
    '#passwordError',
    '#confirmPwdError',
    '#over18Error',
  ] as const;

  /**
   * Where the form lands once the server has answered, whether or not the
   * account was created: `id=0` on success, `id=1` on failure.
   */
  private static readonly OUTCOME_URL = /\/ssoamweb\/login\/done\//;

  /** The outcome page's heading on success. Anything else is a failure. */
  private static readonly ACCOUNT_CREATED = 'Account Created';

  private static readonly TIMEOUTS = {
    form: 60000,
    submit: 60000,
  } as const;

  constructor(page: Page) {
    super(page);
  }

  /** Opens the form and waits for it to be ready to type into. */
  async open(): Promise<void> {
    await this.navigateTo(AcsSignUpPage.URL);
    await this.page
      .locator(AcsSignUpPage.SELECTORS.email)
      .waitFor({ state: 'visible', timeout: AcsSignUpPage.TIMEOUTS.form });
  }

  async fillForm(account: {
    email: string;
    acsId: string;
    firstName: string;
    lastName: string;
    password: string;
  }): Promise<void> {
    const { SELECTORS } = AcsSignUpPage;
    await this.page.locator(SELECTORS.email).fill(account.email);
    await this.page.locator(SELECTORS.firstName).fill(account.firstName);
    await this.page.locator(SELECTORS.lastName).fill(account.lastName);
    // Blur the ACS ID: the form checks it for duplicates on blur and shows
    // "Username already exists! Please enter new username." in #userNameError.
    // Unlike the old ChronosHub form, submitting before that check answers is
    // NOT a silent no-op — the server re-checks — so there is nothing to wait
    // for here, but blurring means a duplicate is named on the form too.
    await this.page.locator(SELECTORS.acsId).fill(account.acsId);
    await this.page.locator(SELECTORS.acsId).press('Tab');
    await this.page.locator(SELECTORS.password).fill(account.password);
    await this.page
      .locator(SELECTORS.confirmPassword)
      .fill(account.password);
    await this.page.locator(SELECTORS.over18Yes).check();
  }

  /**
   * Clicks "Create an account" and proves the account was actually created.
   *
   * The form validates in the browser and simply does nothing when a field is
   * wrong — no navigation, no banner of its own — so a bare click followed by
   * the caller's next step reports the failure somewhere unrelated. Both
   * failure shapes are named here instead: a submit that never left the form,
   * and one that reached the outcome page with a refusal on it.
   */
  async submit(): Promise<void> {
    await this.page.locator(AcsSignUpPage.SELECTORS.submit).click();

    try {
      await this.page.waitForURL(AcsSignUpPage.OUTCOME_URL, {
        timeout: AcsSignUpPage.TIMEOUTS.submit,
      });
    } catch {
      throw new Error(
        'The signup form did not submit — it is still on ' +
          `${this.page.url()}. ${await this.describeErrors()}`,
      );
    }

    const heading = (
      await this.page
        .locator(AcsSignUpPage.SELECTORS.outcomeHeading)
        .textContent()
    )?.trim();

    if (heading !== AcsSignUpPage.ACCOUNT_CREATED) {
      // The page's own words, e.g. "You're already logged in." — far more use
      // than "the heading was not Account Created". Read off `body` rather
      // than `main`, which this outcome page is not guaranteed to have: an
      // innerText on a missing element would burn the action timeout inside
      // the error path and hide the error it was built to report.
      const reason = (await this.page.locator('body').innerText())
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line && line !== 'Skip Navigation')
        .slice(0, 3)
        .join(' — ');
      throw new Error(
        `ACS refused to create the account: "${heading}" (${this.page.url()}). ${reason}`,
      );
    }
  }

  /** Registers one account, start to finish. */
  async register(account: {
    email: string;
    acsId: string;
    firstName: string;
    lastName: string;
    password: string;
  }): Promise<void> {
    await this.open();
    await this.fillForm(account);
    await this.submit();
  }

  /** One field's validation message, for a spec that wants to assert on it. */
  getFieldError(selector: string): Locator {
    return this.page.locator(selector);
  }

  /**
   * Whatever validation messages are VISIBLE right now, as one line.
   *
   * Visible, not present: every message here is pre-rendered in the DOM and
   * revealed when it applies — the same trap the login, File Upload and
   * Details & Comments forms set — so reading text alone reports messages
   * about a form with nothing wrong with it.
   */
  private async describeErrors(): Promise<string> {
    const messages: string[] = [];
    for (const selector of AcsSignUpPage.ERROR_SELECTORS) {
      const error = this.page.locator(selector);
      if (!(await error.isVisible())) continue;
      const text = (await error.textContent())?.trim();
      if (text) messages.push(`${selector}: "${text}"`);
    }
    return messages.length
      ? `Visible validation messages — ${messages.join('; ')}.`
      : 'No field is showing a validation message.';
  }
}
