import { Locator, Page, Response } from '@playwright/test';
import { BaseAuth } from './BaseAuth';
import { logger } from '../../utils/logger.instance';

export class RegistrationPage extends BaseAuth {
  private static readonly SELECTORS = {
    typeaheadResult: '.typeahead__result',
    passwordFields: 'input[type="password"]',
  } as const;

  private static readonly TEXT = {
    registerButton: 'Register',
  } as const;

  private static readonly TIMEOUTS = {
    typeahead: 30000,
    register: 30000,
    duplicateCheck: 60000,
    createUser: 60000,
  } as const;

  // How many times to re-enter a field whose duplicate check didn't answer.
  private static readonly CHECK_ATTEMPTS = 3;

  // What a duplicate pre-check looks like when it ANSWERED: 404 = the value is
  // free, 200 = it is already taken. Either verdict lets the form submit. Any
  // other status is the check failing, not answering — see fillCheckedField.
  private static readonly ANSWERED_STATUSES: readonly number[] = [200, 404];

  // The duplicate pre-check the form fires on blur for the Email and ACS ID
  // fields: GET .../core/usermanagement/user/checkuserexists?user=<value>.
  private static readonly DUPLICATE_CHECK_PATH = 'checkuserexists';

  // What Register actually submits: POST .../user/createuser?profileId=acs.
  private static readonly CREATE_USER_PATH = 'createuser';

  constructor(page: Page) {
    super(page);
  }

  getField(label: string): Locator {
    return this.page.getByLabel(label);
  }

  async fillField(label: string, value: string): Promise<void> {
    const field = this.getField(label);
    await field.fill(value);
    await field.press('Tab');
  }

  async fillPasswordFields(value: string): Promise<void> {
    const fields = this.page.locator(RegistrationPage.SELECTORS.passwordFields);
    const count = await fields.count();
    for (let i = 0; i < count; i++) {
      await fields.nth(i).fill(value);
      await fields.nth(i).press('Tab');
    }
  }

  async fillOrganization(label: string, value: string): Promise<void> {
    await this.getField(label).pressSequentially(value, { delay: 150 });
  }

  async selectTypeaheadResult(text: string): Promise<void> {
    const result = this.page
      .locator(RegistrationPage.SELECTORS.typeaheadResult)
      .getByText(text);
    await result.waitFor({ state: 'visible', timeout: RegistrationPage.TIMEOUTS.typeahead });
    await result.click();
  }

  /**
   * Types an organization name into the typeahead and selects it.
   * City, State, etc. auto-populate from the selection.
   * @param label - the Organization field label
   * @param organization - organization name to search for and select
   */
  async selectOrganization(label: string, organization: string): Promise<void> {
    await this.fillOrganization(label, organization);
    await this.selectTypeaheadResult(organization);
  }

  /**
   * Fills a field the form duplicate-checks, returning only once that check has
   * ANSWERED. Use it for Email and ACS ID; every other field is a plain fill.
   *
   * Both fields fire `checkuserexists` on blur and the form does NOT wait for
   * it. Clicking Register while either check is unanswered makes the submit a
   * silent no-op — no `createuser` request, no banner, no navigation — so the
   * only symptom is a test burning its whole timeout. Seen twice in CI:
   *
   *   - 2026-09-09, still in flight: the ACS ID check took ~20s to answer and
   *     the Email check answered 0.2s AFTER Register was clicked.
   *   - 2026-09-30, errored instead of answering: the Email check came back
   *     400 after ~29s and the field was marked "We couldn't check whether that
   *     email address is available. Re-enter it to check again."
   *
   * So waiting isn't enough — the check has to come back with a verdict. When
   * it doesn't, this does what the form asks and re-enters the value, which
   * fires a fresh check.
   *
   * The wait is armed BEFORE the fill on every attempt: a response that lands
   * before `waitForResponse` is set up is not seen.
   */
  async fillCheckedField(label: string, value: string): Promise<void> {
    for (
      let attempt = 1;
      attempt <= RegistrationPage.CHECK_ATTEMPTS;
      attempt++
    ) {
      const checked = this.waitForDuplicateCheck(value);
      await this.fillField(label, value);
      const status = (await checked)?.status();

      if (status && RegistrationPage.ANSWERED_STATUSES.includes(status)) return;

      logger.warn(
        `[registration] the duplicate check for "${label}" returned ` +
          `${status ?? 'no response'} (attempt ${attempt}/${RegistrationPage.CHECK_ATTEMPTS}) ` +
          '— re-entering the field',
      );
      // Clear first so the re-fill is a real change: the check fires on blur,
      // and blurring an unchanged value doesn't necessarily fire a new one.
      await this.getField(label).clear();
    }

    throw new Error(
      `The duplicate check for "${label}" never answered in ` +
        `${RegistrationPage.CHECK_ATTEMPTS} attempts, so Register would be a silent ` +
        'no-op. Failing here rather than waiting out a createuser call that is ' +
        'never going to be made.',
    );
  }

  /**
   * One `checkuserexists` response, matched on the EXACT `user` query value:
   * the email URL contains the ACS ID (`user=<acsId>@<domain>`), so a substring
   * match would settle on the wrong response. Resolves undefined if none comes.
   */
  private waitForDuplicateCheck(value: string): Promise<Response | undefined> {
    return this.page
      .waitForResponse(
        (response) =>
          response.url().includes(RegistrationPage.DUPLICATE_CHECK_PATH) &&
          new URL(response.url()).searchParams.get('user') === value,
        { timeout: RegistrationPage.TIMEOUTS.duplicateCheck },
      )
      .catch(() => undefined);
  }

  /**
   * Resolves with the `createuser` response that Register submits.
   *
   * The app shows NOTHING when this call fails — verified against publishprep
   * by aborting the POST: the form just sits there fully filled, the Register
   * button stays put, the notifications region stays empty and the URL stays on
   * `?state=register`. So a server-side failure is indistinguishable from "the
   * app didn't redirect", and a spec that only waits for the redirect burns its
   * whole timeout without ever naming the cause (CI, 2026-09-03).
   *
   * Arm this BEFORE clicking Register and assert on the status afterwards, so a
   * failed create is reported as a failed create.
   */
  waitForAccountCreated() {
    return this.page.waitForResponse(
      (response) =>
        response.url().includes(RegistrationPage.CREATE_USER_PATH) &&
        response.request().method() === 'POST',
      { timeout: RegistrationPage.TIMEOUTS.createUser },
    );
  }

  async clickRegister(): Promise<void> {
    const button = this.page.getByRole('button', {
      name: RegistrationPage.TEXT.registerButton,
    });
    await button.waitFor({ state: 'visible', timeout: RegistrationPage.TIMEOUTS.register });
    await button.click();
  }
}
