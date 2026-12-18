// tests/system/utils/auth-helper.ts
import { Locator, Page } from '@playwright/test';
import { mkdirSync } from 'fs';
import { dirname } from 'path';
import { AuthConfig } from '../fixtures/types/interfaces';
import { isReviewerAccount } from '../fixtures/config/test-config';
import { logger } from '../utils/logger.instance';

interface AuthPageManager {
  getPage(): Page;
  login: {
    navigateTo(url: string): Promise<void>;
    login(username: string, password: string): Promise<void>;
    // Optional so any lighter stand-in for the login page object still
    // satisfies this interface; it only enriches the failure message.
    getAuthErrorText?(): Promise<string | null>;
    // waitForLoginForm(timeout?: number): Promise<void>; // PARKED — see performLogin note
  };
  roleSelection: { selectRole(): Promise<void> };
  // Optional for the same reason as getAuthErrorText above: a lighter stand-in
  // still satisfies the type. When present, authenticate() uses it to PROVE the
  // session before saving it — see verifySessionIsUsable.
  home?: {
    navigateTo(url: string): Promise<void>;
    getProfileAvatar(): Locator;
  };
}

/**
 * How long the signed-in header gets to appear on a guarded route.
 *
 * Generous, and retried once, on purpose: a slow SSO handshake must not be
 * mistaken for a broken session. selfHealAccount() turns a throw from here into
 * a ROTATION, and retiring a healthy account over one slow login is the
 * pool-drain failure this file has hit repeatedly (2026-08-18, 2026-09-30,
 * 2026-10-25).
 */
const SESSION_PROOF_TIMEOUT = 30_000;
const SESSION_PROOF_ATTEMPTS = 3;

export class AuthHelper {
  private username?: string;
  private password?: string;

  constructor(
    private pageManager: AuthPageManager,
    private baseURL: string,
  ) {}

  async authenticate(config: AuthConfig): Promise<void> {
    const { username, password, authFilePath, accountName } = config;
    const loginRetries = config.loginRetries ?? 3;
    this.username = username;
    this.password = password;
    const page = this.pageManager.getPage();
    const context = page.context();

    // Block Osano cookie consent network requests
    await this.blockOsanoRequests(page);

    // Ensure directory exists
    mkdirSync(dirname(authFilePath), { recursive: true });

    // Perform login
    await this.performLogin(username, password);

    // Handle role selection if needed
    if (isReviewerAccount(username)) {
      await this.pageManager.roleSelection.selectRole();
    }
    // Wait for session to be active
    await this.waitForSession(page, accountName, loginRetries);

    // Add Osano cookies
    await this.addOsanoCookies(context, page, accountName);

    // Add feature flags from environment if present
    await this.addFeatureFlags(context, page, accountName);

    // Prove the session works BEFORE writing it to disk — the state is only
    // worth saving if it can actually open a guarded route. See
    // AuthConfig.skipSessionProof for the one caller that opts out.
    if (!config.skipSessionProof) {
      await this.verifySessionIsUsable(page, accountName);
    }

    // Save authenticated state
    await this.saveStorageState(context, authFilePath, accountName);
  }

  private async blockOsanoRequests(page: Page): Promise<void> {
    await page.route('**/*osano*/**', (route) => route.abort());
    await page.route('**/cmp.osano.com/**', (route) => route.abort());
  }

  private async performLogin(
    username: string,
    password: string,
  ): Promise<void> {
    await this.pageManager.login.navigateTo(this.baseURL);
    // PARKED (2026-07-29): SPA blank-first-paint reload-fallback. A transient
    // failure to render the login form once hung fill() for the full 150s timeout
    // and skipped the whole ingestion pipeline. Parked pending a keep-vs-Option-B
    // decision — see memory `project_auth_login_hardening_parked`. To re-enable,
    // uncomment this block plus the two companion spots noted in that memory.
    // try {
    //   await this.pageManager.login.waitForLoginForm();
    // } catch {
    //   await this.pageManager.getPage().reload({ waitUntil: 'domcontentloaded' });
    //   await this.pageManager.login.waitForLoginForm();
    // }
    await this.pageManager.login.login(username, password);
  }

  /**
   * Opens a GUARDED route and waits for the signed-in header, so a storage
   * state is never saved for a session that cannot actually open anything.
   *
   * waitForSession() only knows where the browser ENDED UP, and /app/home is
   * not proof of anything: the app serves it to a signed-out visitor, and it is
   * also where the browser sits part-way through the SSO handshake. So a login
   * can satisfy it before the session is usable, and saveStorageState() then
   * writes a state that bounces every guarded route back through /app/login.
   * Measured 2026-11-12: ten ACS Tests jobs died on a submission control that
   * could never render, because the form was never on screen.
   *
   * Check the BEHAVIOUR, not the cookies. A broken state was missing the IdP's
   * `auth0` cookie, which looks like the smoking gun — but a later state that
   * works downstream is missing it too, so the cookie is a symptom at best and
   * vendor-specific besides (this suite has already lived through one IdP
   * migration). "Can it open a guarded route" is the question that matters.
   *
   * /app/home stays an accepted landing in isLoggedIn() deliberately — an
   * account with no manuscripts really does land there — so the proof belongs
   * HERE, on a marker, not in the URL predicate. (Same lesson as the 2026-10-21
   * Submission Tools entry: through an SSO handshake, any URL-shaped wait is a
   * guess about a redirect chain you do not control.)
   *
   * Accounts 2 and 3 were already immune by accident, because
   * selfHealAccount() happens to open the Author Dashboard before saving;
   * account 1 has no self-heal, so nothing forced the handshake to finish.
   * This makes the check part of authenticate() for every account.
   *
   * Skipped for the reviewer: after the role hand-off that session lives on
   * ScholarOne, where none of the ChronosHub header selectors exist
   * (2026-09-02).
   */
  /**
   * Resolves true as soon as the signed-in header appears, false as soon as
   * the role picker does (or if neither shows up in time). Racing them is what
   * makes this immune to the picker arriving a beat after the navigation —
   * a one-shot URL read is not.
   */
  private async waitForDashboardOrRoleScreen(
    page: Page,
    home: NonNullable<AuthPageManager['home']>,
  ): Promise<boolean> {
    const avatar = home
      .getProfileAvatar()
      .waitFor({ state: 'visible', timeout: SESSION_PROOF_TIMEOUT })
      .then(() => true);
    const rolePicker = page
      .waitForURL(/\/app\/role-selection/, { timeout: SESSION_PROOF_TIMEOUT })
      .then(() => false);

    try {
      return await Promise.race([avatar, rolePicker]);
    } catch {
      return false;
    } finally {
      void avatar.catch(() => {});
      void rolePicker.catch(() => {});
    }
  }

  private async verifySessionIsUsable(
    page: Page,
    accountName: string,
  ): Promise<void> {
    const home = this.pageManager.home;
    if (!home || isReviewerAccount(this.username)) return;

    for (let attempt = 1; attempt <= SESSION_PROOF_ATTEMPTS; attempt++) {
      await home.navigateTo(`${this.baseURL}/app/dashboard`);

      // A multi-role account is sent to the role picker instead of the page
      // that was asked for. ANSWER IT and look again rather than condemning
      // the account on sight.
      //
      // The redirect is CLIENT-SIDE and arrives AFTER the navigation settles,
      // so reading page.url() here answers "/app/dashboard" and the picker
      // turns up during the wait that follows. Measured in CI on 2026-12-09:
      // the clear logged nothing and all three attempts still ended at
      // /app/role-selection. So wait for whichever appears — the signed-in
      // header or the picker — and only then decide.
      let signedIn = await this.waitForDashboardOrRoleScreen(page, home);

      if (!signedIn && (await this.clearRoleSelectionIfShown(page, accountName))) {
        // The role is chosen now; the dashboard should follow.
        signedIn = await this.waitForDashboardOrRoleScreen(page, home);
      }

      if (signedIn) return;

      if (attempt === SESSION_PROOF_ATTEMPTS) break;

      // Log in AGAIN rather than just reloading. A half-finished handshake does
      // not complete on its own — measured 2026-11-12, the dashboard rendered
      // with no header twice, 35s apart, and a fresh login then landed on
      // /app/dashboard and worked. (The dashboard painting empty rather than
      // erroring is the same shape as the 2026-10-27 expired-token entry: the
      // swimlane calls 403 and the app shows a bare page.)
      logger.warn(
        `[${accountName}] no signed-in header on /app/dashboard ` +
          `(attempt ${attempt}/${SESSION_PROOF_ATTEMPTS}, at ${page.url()}) — ` +
          'the SSO handshake did not finish. Logging in again.',
      );
      await this.performLogin(this.username!, this.password!);
      await page
        .waitForURL((url) => this.isLoggedIn(url.href), { timeout: 60_000 })
        .catch(() => undefined);
    }

    // Still on the role picker after every attempt — including one that
    // answered it — means the choice genuinely does not persist, so every
    // page.goto in every spec would land here instead of the page. Name that
    // precisely: it is an account the platform has not finished setting up,
    // not a half-finished handshake (measured on in_261202_983712, 2026-12-06).
    if (page.url().includes('/role-selection')) {
      throw new Error(
        `[${accountName}] signs in, but every guarded route returns to ` +
          `/app/role-selection across ${SESSION_PROOF_ATTEMPTS} attempts, ` +
          'including ones that picked a role — the choice does not persist, ' +
          'so the account cannot hold a session on any page the suite needs. ' +
          'This is a multi-role account the platform has not finished setting ' +
          'up; it needs fixing in the staging DB or retiring from the pool.',
      );
    }

    throw new Error(
      `[${accountName}] signed in, but the session cannot open /app/dashboard ` +
        `(last URL: ${page.url()}). The storage state was NOT saved: it would ` +
        'carry no IdP session and every downstream job would bounce to ' +
        '/app/login. Re-run setup-auth; if it persists, the account needs ' +
        'healing or rotating.',
    );
  }

  private isLoggedIn(url: string): boolean {
    // /app/home is accepted because an account with no manuscripts lands there
    // rather than on /app/dashboard. It is NOT proof of a usable session — the
    // app also serves it mid-SSO-handshake — so verifySessionIsUsable() does
    // that part on a marker before the state is saved.
    if (url.includes('/dashboard') || url.includes('/home')) return true;
    // ManuscriptCentral dashboard after SSO completes (SSO params are gone)
    if (url.includes('manuscriptcentral.com') && !url.includes('externalSsoSystemId')) return true;
    return false;
  }

  /**
   * Clear the "Select Your Role" screen if the sign-in stopped on it.
   *
   * A multi-role account lands on /app/role-selection instead of a dashboard.
   * The login SUCCEEDED — the app is only asking which role to use — but
   * isLoggedIn() rejects that URL, so waitForSession() reported it as "login
   * did not reach a dashboard" and self-heal retired a perfectly good account.
   * Keying the role step on isReviewerAccount() alone could never cover this:
   * that is one hardcoded ACS ID (REVIEWER_ACS), so ANY other pool account
   * that grows a second role in the staging DB reads as a dead credential.
   * Seen on the profile-names sweep (2026-10-18) and again on 2026-12-06, when
   * it retired account 2's in_261202_983712 mid-run.
   *
   * Decide on the URL, not on the id. Checked synchronously and only after a
   * waitForURL has already given up, so the happy path pays nothing: role
   * selection is a terminal screen that never redirects on its own, so if we
   * are on it now we will still be on it in a moment.
   *
   * Picks whatever selectRole() defaults to (Author) for every account —
   * exactly what the reviewer branch already did here, so no account's
   * behaviour changes; the only difference is WHICH accounts reach it.
   */
  private async clearRoleSelectionIfShown(
    page: Page,
    accountName: string,
  ): Promise<boolean> {
    if (!page.url().includes('/role-selection')) return false;

    logger.warn(
      `[${accountName}] stopped on /app/role-selection — the sign-in worked, ` +
        'the account just holds more than one role. Selecting a role.',
    );

    // Swallow a failure here rather than throwing a locator error: the caller
    // already has a much better message for "we never reached a dashboard",
    // and it quotes the IdP's own words.
    await this.pageManager.roleSelection
      .selectRole()
      .catch((error: unknown) =>
        logger.warn(
          `[${accountName}] could not clear the role-selection screen: ${String(error).split('\n')[0]}`,
        ),
      );

    await page
      .waitForURL((url) => this.isLoggedIn(url.href), { timeout: 60000 })
      .catch(() => undefined);

    return true;
  }

  private async waitForSession(
    page: Page,
    accountName: string,
    maxRetries: number,
  ): Promise<void> {
    page.setDefaultTimeout(60000);

    // Login can land on either the publisher dashboard (/dashboard) or the
    // ManuscriptCentral dashboard (manuscriptcentral.com without SSO params).
    try {
      await page.waitForURL(
        // Settle on role-selection too, so a multi-role account is handled
        // immediately instead of after a pointless 60s timeout. isLoggedIn()
        // still rejects that URL — clearRoleSelectionIfShown() is what turns
        // it into a dashboard.
        (url) => this.isLoggedIn(url.href) || url.href.includes('/role-selection'),
        { timeout: 60000 },
      );
    } catch {
      // Timeout handled below via URL check
    }

    await this.clearRoleSelectionIfShown(page, accountName);

    logger.warn(`[${accountName}] URL after login:`, page.url());

    let retryCount = 0;

    while (!this.isLoggedIn(page.url()) && retryCount < maxRetries) {
      retryCount++;
      logger.warn(
        `[${accountName}] Not logged in, retrying (attempt ${retryCount}/${maxRetries})`,
      );

      await this.performLogin(this.username!, this.password!);

      try {
        await page.waitForURL(
          (url) =>
            this.isLoggedIn(url.href) || url.href.includes('/role-selection'),
          { timeout: 60000 },
        );
      } catch {
        // Timeout handled via URL check in while condition
      }

      await this.clearRoleSelectionIfShown(page, accountName);

      logger.warn(
        `[${accountName}] URL after retry ${retryCount}:`,
        page.url(),
      );
    }

    if (!this.isLoggedIn(page.url())) {
      // Fail here rather than falling through. The caller's next steps save the
      // storage state, so a silent failure writes a signed-out session to
      // auth*.json and every downstream project inherits it — failing far from
      // the real cause. Throwing is also what lets the self-heal pre-check tell
      // a dead pool ACS ID from a working one.
      // Ask the IdP why, and say so. Without this, a rejected credential, an
      // expired account and a moved login form are all reported identically as
      // "did not reach a dashboard" — which is how the 2026-10-22 Auth0
      // migration came back as a broken locator three call-frames away, and
      // how the 2026-10-15 Scholar1 outage read before its login helper
      // learned the same trick.
      const reason = await this.pageManager.login
        .getAuthErrorText?.()
        .catch(() => null);
      throw new Error(
        `[${accountName}] login did not reach a dashboard after ${maxRetries} retry(ies) — ` +
          `last URL: ${page.url()}` +
          (reason ? ` — the login form says: "${reason}"` : ''),
      );
    }

    logger.warn(
      retryCount > 0
        ? `[${accountName}] ✓ Login completed successfully after ${retryCount} retry(ies)`
        : `[${accountName}] ✓ Login completed successfully`,
    );
  }

  private async addOsanoCookies(
    context: any,
    page: Page,
    accountName: string,
  ): Promise<void> {
    const currentUrl = new URL(page.url());
    const hostname = currentUrl.hostname;
    const cookieDomain = hostname.includes('acs.org') ? '.acs.org' : hostname;
    const isSecure = currentUrl.protocol === 'https:';

    logger.info(
      `[${accountName}] Setting Osano cookies for domain: ${cookieDomain}`,
    );

    try {
      await context.addCookies([
        {
          name: 'osano_consentmanager_status',
          value: 'DENY',
          domain: cookieDomain,
          path: '/',
          expires: Math.floor(Date.now() / 1000) + 365 * 24 * 60 * 60,
          httpOnly: false,
          secure: isSecure,
          sameSite: 'Lax',
        },
        {
          name: 'osano_consentmanager',
          value: 'true',
          domain: cookieDomain,
          path: '/',
          expires: Math.floor(Date.now() / 1000) + 365 * 24 * 60 * 60,
          httpOnly: false,
          secure: isSecure,
          sameSite: 'Lax',
        },
        {
          name: 'osano_consentmanager_uuid',
          value: 'playwright-test-uuid',
          domain: cookieDomain,
          path: '/',
          expires: Math.floor(Date.now() / 1000) + 365 * 24 * 60 * 60,
          httpOnly: false,
          secure: isSecure,
          sameSite: 'Lax',
        },
      ]);

      logger.info(`[${accountName}] ✓ Osano cookies added successfully`);
    } catch (error) {
      logger.error(`[${accountName}] Failed to add Osano cookies:`, error);
    }
  }

  private async addFeatureFlags(
    context: any,
    page: Page,
    accountName: string,
  ): Promise<void> {
    const featureFlags = process.env.FEATURE_FLAGS;

    if (!featureFlags || featureFlags !== 'true') {
      return;
    }

    const currentUrl = new URL(page.url());
    const hostname = currentUrl.hostname;
    const cookieDomain = hostname.includes('acs.org') ? '.acs.org' : hostname;
    const isSecure = currentUrl.protocol === 'https:';

    logger.info(
      `[${accountName}] Setting feature flag cookie for domain: ${cookieDomain}`,
    );

    try {
      await context.addCookies([
        {
          name: 'featureFlags',
          value: 'newAuthorDashboard=true',
          domain: cookieDomain,
          path: '/',
          expires: Math.floor(Date.now() / 1000) + 365 * 24 * 60 * 60,
          httpOnly: false,
          secure: isSecure,
          sameSite: 'Lax',
        },
      ]);

      logger.info(
        `[${accountName}] ✓ Feature flag added: newAuthorDashboard=true`,
      );
    } catch (error) {
      logger.error(
        `[${accountName}] Failed to add feature flag cookie:`,
        error,
      );
    }
  }

  private async saveStorageState(
    context: any,
    authFilePath: string,
    accountName: string,
  ): Promise<void> {
    // Playwright's storage state (cookies + origins) is the whole session the
    // suite reuses via `storageState: <path>`; write it straight to the file.
    await context.storageState({ path: authFilePath });

    const savedState = await context.storageState();

    const osanoCookies = savedState.cookies.filter((c: any) =>
      c.name.includes('osano'),
    );
    logger.info(
      `[${accountName}] Saved ${osanoCookies.length} Osano cookies to storage state`,
    );
    logger.warn(`[${accountName}] ✓ Authentication setup completed`);
  }
}
