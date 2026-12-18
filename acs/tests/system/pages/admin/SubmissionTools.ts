import { Browser, BrowserContext, Locator, Page, expect } from '@playwright/test';
import Login from '../auth/Login';
import { admin_account } from '../../fixtures/config/test-config';
import { APP_PATHS } from '../../fixtures/journal-config/journal-configs';
import { OSANO_HEADERS } from '../../constants/browser-options';
import { logger } from '../../utils/logger.instance';

/**
 * The admin-only Submission Tools page (`/app/submission-tools`).
 *
 * Three tabs; only "View Generated XML" is modelled. It takes a publication id
 * and renders the JATS XML the ingestion generator WOULD emit for it — read
 * only, no state changes — which is how a submission's affiliations can be
 * checked against what the author actually typed.
 *
 * Mapped live 2026-10-21.
 */
export default class SubmissionTools {
  static readonly PATH = '/app/submission-tools';

  private static readonly SELECTORS = {
    // The viewer renders the XML as one line-numbered row per line; the line's
    // text lives in __lcontent, and the gutter's line NUMBER in a sibling node.
    // Reading the rows would interleave "145" into the XML, so always read
    // __lcontent and never the row.
    xmlLine: '.xml-viewer__lcontent',
    xmlBlock: '.xml-viewer__block',
  } as const;

  static readonly TEXT = {
    publicationIdField: 'Publication ID',
    viewButton: 'View',
    lookupFailed: 'Lookup failed',
    navLink: 'Submission Tools',
  } as const;

  constructor(private page: Page) {}

  get publicationIdInput(): Locator {
    return this.page.getByRole('textbox', {
      name: SubmissionTools.TEXT.publicationIdField,
    });
  }

  get viewButton(): Locator {
    return this.page.getByRole('button', {
      name: SubmissionTools.TEXT.viewButton,
      exact: true,
    });
  }

  /** The rendered XML's lines. Empty until a lookup succeeds. */
  get xmlLines(): Locator {
    return this.page.locator(SubmissionTools.SELECTORS.xmlLine);
  }

  /** Shown instead of the XML when the id matches no submission. */
  get lookupError(): Locator {
    return this.page.getByText(SubmissionTools.TEXT.lookupFailed);
  }

  async goto(): Promise<void> {
    logger.action('Opening the admin Submission Tools page');
    await this.page.goto(SubmissionTools.PATH);

    // Say WHAT went wrong rather than leaving a bare locator timeout. The page
    // only renders for a signed-in admin — an unauthenticated visit is bounced
    // to SSO and lands somewhere else entirely — so a missing Publication ID
    // box almost always means the sign-in didn't take, not a stale selector.
    // (Same lesson as the Scholar1 login: assert a post-login marker in the
    // helper, or a credential outage is reported as a broken locator three call
    // frames away.)
    try {
      await this.publicationIdInput.waitFor({
        state: 'visible',
        timeout: 60000,
      });
    } catch {
      const bodyText = await this.page
        .locator('body')
        .innerText()
        .catch(() => '(could not read the page)');
      throw new Error(
        `Submission Tools did not render for admin "${admin_account.acsID}". ` +
          `Landed on ${this.page.url()}. Page said: ${bodyText.slice(0, 400)}`,
      );
    }
  }

  /**
   * Looks a publication up and returns its generated XML as text.
   *
   * @param publicationId - the GUID the submit call returned, e.g.
   *   `21ED4DD5-F5CA-43C5-A411-82A5E45A7B93`
   */
  async viewGeneratedXml(publicationId: string): Promise<string> {
    logger.action(`Viewing generated XML for publication ${publicationId}`);
    await this.publicationIdInput.fill(publicationId);
    await this.viewButton.click();

    // Fail with the page's own message rather than a bare locator timeout when
    // the id isn't a submission — that is the difference between "the id was
    // wrong" and "the viewer is broken".
    await expect(
      this.page.locator(SubmissionTools.SELECTORS.xmlBlock),
      `Submission Tools found no submission for publication id "${publicationId}"`,
    ).toBeVisible({ timeout: 60000 });

    return this.getXml();
  }

  /** The currently rendered XML, lines rejoined in order. */
  async getXml(): Promise<string> {
    return (await this.xmlLines.allTextContents()).join('\n');
  }
}

/**
 * Opens Submission Tools in its own context, signed in as the admin account.
 *
 * A separate context on purpose: the suite's own storage state belongs to an
 * author account, and the test needs BOTH open at once — the author to submit,
 * the admin to read the XML back.
 *
 * The admin does NOT land on `/app/dashboard` after signing in (it goes to the
 * admin area instead), so `AuthHelper`, which waits for an author dashboard,
 * cannot be reused here.
 */
export async function openSubmissionToolsAsAdmin(
  browser: Browser,
  baseURL: string,
): Promise<{
  context: BrowserContext;
  page: Page;
  submissionTools: SubmissionTools;
}> {
  const context = await browser.newContext({
    baseURL,
    // `use.extraHTTPHeaders` doesn't reach a context created here — without
    // these the Osano consent banner can cover the page.
    extraHTTPHeaders: OSANO_HEADERS,
  });
  const page = await context.newPage();

  logger.info(`Signing into Submission Tools as admin "${admin_account.acsID}"`);
  await page.goto(APP_PATHS.LOGIN);
  await new Login(page).login(admin_account.acsID, admin_account.pw);

  // Wait for the SSO round trip to actually land before navigating anywhere —
  // a goto() fired mid-handshake is either cancelled outright ("Navigation to
  // /app/submission-tools is interrupted by another navigation to
  // ssoimpl.acs.org/idpservice/login") or served before the session exists and
  // bounced to a dashboard, neither of which looks like a sign-in problem.
  //
  // Wait on a MARKER, not a URL. A URL predicate is the trap here: the SSO
  // chain passes back through the app's OWN host at `/entry.html` before it
  // finishes, so "on the app host and no longer on /app/login" is already true
  // mid-flight and resolves ~8s early (measured 2026-10-21). The admin nav's
  // "Submission Tools" link is the honest marker — it proves the session
  // exists AND that this account still has admin rights, and it is equally
  // valid wherever the admin happens to land.
  await page
    .getByRole('link', { name: SubmissionTools.TEXT.navLink })
    .first()
    .waitFor({ state: 'visible', timeout: 60000 })
    .catch(() => {
      throw new Error(
        `Admin sign-in as "${admin_account.acsID}" did not reach the admin ` +
          `area — no "${SubmissionTools.TEXT.navLink}" nav link after login. ` +
          `Landed on ${page.url()}. Check the ADMIN_ACS / PW credentials and ` +
          'that the account still has admin rights.',
      );
    });

  const submissionTools = new SubmissionTools(page);
  await submissionTools.goto();

  return { context, page, submissionTools };
}
