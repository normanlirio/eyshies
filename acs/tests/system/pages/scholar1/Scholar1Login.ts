import { S1Session } from '@/system/utils/Scholar1Manager';
import { TIMEOUTS } from '@/system/constants/test-timeouts';

export class Scholar1Login {
  private readonly SELECTORS = {
    userId: 'input[name="USERID"]',
    password: 'input[name="PASSWORD"]',
    // Shown once we're actually inside the app — the same marker goHome() waits
    // on. Two render on the welcome page, so always scope to the first.
    journalSelector: 'span[title="Select a journal..."]',
  };

  // ScholarOne re-serves the SAME login page with a banner when it rejects a
  // sign-in, so matching on the message is more durable than its markup.
  private static readonly REJECTION_TEXT =
    /User ID and\/or Password|account has been locked|not a valid/i;

  constructor(private session: S1Session) {}

  async signIn(username: string, password: string) {
    const page = this.session.page;

    // No login form means a stored session already got us in (callers that pass
    // loadStoredAuth: true), so there is nothing to do.
    const formVisible = await page
      .locator(this.SELECTORS.userId)
      .isVisible({ timeout: TIMEOUTS.ELEMENT_VISIBLE })
      .catch(() => false);
    if (!formVisible) return;

    await page.fill(this.SELECTORS.userId, username);
    await page.fill(this.SELECTORS.password, password);
    await page.keyboard.press('Enter');
    await page.waitForLoadState('domcontentloaded');

    // Confirm the sign-in actually took. A rejected login re-renders the login
    // page, which still "loads" fine — so without this check the run carries on
    // and dies 15s later in goHome() waiting for the journal selector, which
    // reads like a broken locator rather than bad credentials. Every S1 project
    // (unsubmit / reject / revision / transfer / setup) logs in through here.
    const signedIn = await page
      .locator(this.SELECTORS.journalSelector)
      .first()
      .waitFor({ state: 'visible', timeout: TIMEOUTS.NAVIGATION })
      .then(() => true)
      .catch(() => false);
    if (signedIn) return;

    const banner = await page
      .getByText(Scholar1Login.REJECTION_TEXT)
      .first()
      .textContent()
      .catch(() => null);
    const reason = banner?.trim().replace(/\s+/g, ' ')
      ?? `no journal selector and no error banner — still on ${page.url()}`;
    throw new Error(
      `Scholar1 login failed for user "${username}": ${reason}. `
        + 'Check the ACS_WORKFLOW_USER / ACS_WORKFLOW_PW secrets and that the '
        + 'ScholarOne editor account is still active.',
    );
  }
}
