import { Page, Locator } from '@playwright/test';
import { TIMEOUTS } from '@/system/constants/test-timeouts';

/** What the Reviewer hand-off settled on. */
export type ParagonPlusHandoff = {
  /**
   * `signedIn`     — ScholarOne rendered the reviewer's page.
   * `signInForm`   — an IdP login form was served instead.
   * `bouncedToApp` — the hand-off came straight back to this app without ever
   *                  reaching ScholarOne. Seen 2026-12-07: the SSO hop goes to
   *                  `ssoimpl.acs.org/idpx/login` — the LEGACY pre-Auth0 IdP
   *                  (see the 2026-10-22 migration entry) — which no longer
   *                  holds a session, so it returns to /app/home. This renders
   *                  neither a "Log Out" link nor a username field, so the
   *                  two-way race could not settle and every reviewer test
   *                  burned its full 150s on a locator that would never exist.
   */
  state: 'signedIn' | 'signInForm' | 'bouncedToApp';
  /** Where the hand-off came to rest, for the caller's error message. */
  url: string;
  /**
   * True when the sign-in form belongs to ACS's PRODUCTION hosts.
   *
   * A staging hand-off must stay on acs-impl.manuscriptcentral.com /
   * loginimpl.acs.org. Landing on a production host means the environment's
   * ScholarOne SSO is pointed at production, which a staging session can never
   * satisfy — an environment fault, not a suite or credentials one. A sign-in
   * form on a STAGING host is the opposite: the config is right and the
   * session was refused, which is a real failure.
   */
  landedOnProductionHost: boolean;
};

/**
 * ACS Paragon Plus (ScholarOne) — where picking the Reviewer role hands off. A
 * different app on a different domain, so no ChronosHub page object applies.
 *
 * Unlike the other `scholar1/` objects (which drive the admin `S1Session`) this
 * wraps the same `Page` the app navigated in.
 */
export default class ParagonPlus {
  private static readonly LINK_NAMES = {
    logOut: 'Log Out',
  } as const;

  private static readonly ROLES = {
    link: 'link' as const,
  } as const;

  /**
   * Whatever the IdP serves when it will not accept the hand-off. Both the ACS
   * Auth0 tenants render the same form, so match the field rather than a host.
   */
  private static readonly SIGN_IN_FIELD = '#username, input[name="username"]';

  /** ACS's production hosts. The staging twins all carry an `impl` suffix. */
  private static readonly PRODUCTION_HOSTS = [
    'login.acs.org',
    'account.acs.org',
    'acs.manuscriptcentral.com',
  ] as const;

  /**
   * Where a FAILED hand-off comes back to. Matched on the path rather than the
   * host so it works against any environment: /app/home is this app's own
   * landing, and reaching it means we never got to ScholarOne at all.
   *
   * Deliberately NOT /app/role-selection — that is where the hand-off STARTS,
   * so racing on it would match before the browser has gone anywhere.
   */
  private static readonly APP_BOUNCE_URL = /\/app\/home/;

  /** How long a bounce has to stay put before it counts as the landing. */
  private static readonly BOUNCE_SETTLE_MS = 3000;

  private readonly page: Page;
  private readonly logOutLink: Locator;
  private readonly signInField: Locator;

  constructor(page: Page) {
    this.page = page;
    // The header renders one visible "Log Out"; `.first()` keeps this immune to
    // ScholarOne repeating it in a hidden/footer nav.
    this.logOutLink = page
      .getByRole(ParagonPlus.ROLES.link, {
        name: ParagonPlus.LINK_NAMES.logOut,
      })
      .first();
    this.signInField = page.locator(ParagonPlus.SIGN_IN_FIELD).first();
  }

  // Getters
  getLogOutLink() {
    return this.logOutLink;
  }

  // Actions
  /**
   * Waits for the Reviewer hand-off to settle, and reports which way it went.
   *
   * It can land on an IdP sign-in form instead of ScholarOne — that form loads
   * perfectly well, so a bare wait on "Log Out" reports a broken locator 150s
   * later rather than the refused hand-off three frames up. Racing the two and
   * returning the landing lets the caller tell an environment fault (a
   * production host) from a real one (a staging host), which look identical on
   * screen.
   *
   * No default timeout: it inherits the configured action budget, since the
   * happy path is a real cross-domain SSO hop and must not be given less than
   * the rest of the suite.
   */
  async waitForHandoff(timeout?: number): Promise<ParagonPlusHandoff> {
    // Three-way race, not two. The losers are swallowed: once one branch has
    // settled the others are irrelevant, and an unawaited Playwright wait
    // rejects when the test ends.
    const scholarOne = this.logOutLink
      .or(this.signInField)
      .first()
      .waitFor({ state: 'visible', timeout })
      .then(() => 'scholarOne' as const);
    const bounced = this.page
      .waitForURL(ParagonPlus.APP_BOUNCE_URL, { timeout })
      .then(() => 'bounced' as const);

    let landing: 'scholarOne' | 'bounced';
    try {
      landing = await Promise.race([scholarOne, bounced]);
    } finally {
      void scholarOne.catch(() => {});
      void bounced.catch(() => {});
    }

    if (landing === 'bounced') {
      // Confirm it stayed: the hop could in principle pass back through the
      // app on its way somewhere real, and a one-shot URL read cannot tell a
      // waypoint from a destination (the 2026-10-21 "wait for a MARKER, not a
      // URL" lesson). If ScholarOne shows up during the settle, believe that.
      const reachedScholarOne = await this.logOutLink
        .or(this.signInField)
        .first()
        .waitFor({
          state: 'visible',
          timeout: ParagonPlus.BOUNCE_SETTLE_MS,
        })
        .then(() => true)
        .catch(() => false);

      if (!reachedScholarOne) {
        const url = this.page.url();
        return {
          state: 'bouncedToApp',
          url,
          landedOnProductionHost: ParagonPlus.PRODUCTION_HOSTS.some((host) =>
            url.includes(host),
          ),
        };
      }
    }

    const signedIn = await this.logOutLink
      .waitFor({ state: 'visible', timeout: TIMEOUTS.ELEMENT_VISIBLE })
      .then(() => true)
      .catch(() => false);

    const url = this.page.url();
    return {
      state: signedIn ? 'signedIn' : 'signInForm',
      url,
      landedOnProductionHost: ParagonPlus.PRODUCTION_HOSTS.some((host) =>
        url.includes(host),
      ),
    };
  }

  /**
   * Logs out of ScholarOne. This also ends the ChronosHub session and lands
   * back on /app/home, so it is the reviewer's logout.
   */
  async logout() {
    await this.logOutLink.click();
  }
}
