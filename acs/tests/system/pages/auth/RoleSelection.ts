import { Page, Locator } from '@playwright/test';
import { BaseAuth } from './BaseAuth';
import { logger } from '../../utils/logger.instance';

export default class RoleSelection extends BaseAuth {
  private static readonly SELECTORS = {
    roleButton: 'button[type="button"]',
    roles: '.roles',
  } as const;

  private static readonly TEXT = {
    author: /^Author/,
    reviewer: /^Reviewer/,
  } as const;

  private static readonly BUTTON_NAMES = {
    selectRole: 'Select Role',
  } as const;

  private static readonly ROLES = {
    button: 'button' as const,
  } as const;

  private static readonly TIMEOUTS = {
    selectRole: 120000,
    rolesVisible: 30000,
    leaveScreen: 60000,
  } as const;

  /** The app's own path for the role picker. */
  private static readonly PATH_FRAGMENT = '/role-selection';

  /** Every place a sign-in can come to rest: a dashboard, home, or this screen. */
  private static readonly LANDED_URL = /\/app\/(home|dashboard|role-selection)/;

  // Locator instances
  private readonly role: Locator;
  private readonly selectRoleBtn: Locator;

  constructor(page: Page) {
    super(page);
    this.role = page
      .locator(RoleSelection.SELECTORS.roleButton)
      .filter({ hasText: RoleSelection.TEXT.author });
    this.selectRoleBtn = page.getByRole(RoleSelection.ROLES.button, {
      name: RoleSelection.BUTTON_NAMES.selectRole,
    });
  }

  get roles() {
    return this.page.locator(RoleSelection.SELECTORS.roles);
  }

  // Actions
  async selectRole(role: RegExp = RoleSelection.TEXT.author) {
    await this.roles.getByRole('button', { name: role, exact: false }).click();
  }

  async selectAuthorRole() {
    await this.selectRole(RoleSelection.TEXT.author);
  }

  /**
   * Picks the Reviewer role. Note this hands the user off to ScholarOne
   * (ACS Paragon Plus) on a different domain — it does not stay in this app.
   */
  async selectReviewerRole() {
    await this.selectRole(RoleSelection.TEXT.reviewer);
  }

  /**
   * Waits for a direct sign-in to land, then clears the role screen if that is
   * where it landed.
   *
   * AuthHelper does this itself, but the login/logout specs drive
   * `Login.login()` straight and so bypass it — and on 2026-12-09 the shared
   * AUTHOR account (process.env.ACS) grew a second role, so it now stops here
   * too. Without this their next wait sits on /app/role-selection until it
   * times out, reporting a sign-in that actually worked as a failure.
   *
   * The wait matters: right after login() the browser can still be mid-SSO, so
   * reading the URL immediately would miss the role screen that is about to
   * appear. Swallows its own timeout — the caller asserts the landing.
   */
  async settleAfterLogin(): Promise<void> {
    await this.page
      .waitForURL(RoleSelection.LANDED_URL, {
        timeout: RoleSelection.TIMEOUTS.leaveScreen,
      })
      .catch(() => undefined);
    await this.selectAuthorIfShown();
  }

  /** True when the app is currently asking which role to use. */
  isShowing(): boolean {
    return this.page.url().includes(RoleSelection.PATH_FRAGMENT);
  }

  /**
   * Clears the "Select Your Role" screen by picking Author, if it is showing.
   *
   * A multi-role account is sent here instead of the page that was asked for,
   * and for some accounts that happens on EVERY navigation, not just at sign-in
   * (measured on in_261202_983712, 2026-12-06). Any flow that navigates as such
   * an account therefore has to be able to answer the question mid-run, not
   * only once at login.
   *
   * Returns whether it acted, so the caller knows to re-navigate: picking a
   * role lands on the dashboard, NOT on the page that was originally
   * requested.
   */
  async selectAuthorIfShown(): Promise<boolean> {
    if (!this.isShowing()) return false;

    await this.roles.waitFor({
      state: 'visible',
      timeout: RoleSelection.TIMEOUTS.rolesVisible,
    });
    await this.selectAuthorRole();
    await this.page
      .waitForURL((url) => !url.href.includes(RoleSelection.PATH_FRAGMENT), {
        timeout: RoleSelection.TIMEOUTS.leaveScreen,
      })
      .catch(() => undefined);

    return true;
  }

  /**
   * Opens `path` as the Author, answering the "Select Your Role" screen if the
   * app puts it in the way.
   *
   * A multi-role account is sent to the picker INSTEAD of the page that was
   * asked for, and picking a role lands on the DASHBOARD rather than that page
   * — so clearing the screen is not enough, the navigation has to be made
   * again. Confirmed live on base_261202_1452 (2026-12-13): sign-in landed on
   * /app/role-selection, picking Author landed on /app/dashboard, and the
   * second goto reached /app/profile and stayed there.
   *
   * Deliberately NOT a `page.addLocatorHandler` like the demographic modal and
   * the draft-save toast (BasePage). Those are overlays — dismiss them and the
   * requested page is still underneath. This one REPLACES the page, so a
   * handler would clear it and leave the caller's wait running against the
   * dashboard, failing on the wrong thing.
   *
   * Costs nothing when the picker is not showing: selectAuthorIfShown() opens
   * with a synchronous URL check, so there is no wait to pay on the normal path.
   *
   * Bounded at two attempts: one to clear the screen, one to arrive. An account
   * whose role choice does not persist asks again on every navigation
   * (in_261202_983712, 2026-12-06), and looping would only hide that.
   */
  async gotoAsAuthor(path: string): Promise<void> {
    for (let attempt = 1; attempt <= 2; attempt++) {
      await this.page.goto(path);

      if (!(await this.selectAuthorIfShown())) return;

      logger.warn(
        `[role-selection] the app asked which role to use on the way to ` +
          `${path} — picked Author, reopening.`,
      );
    }

    throw new Error(
      `Could not open ${path}: the app kept returning to the role selection ` +
        `screen (now at ${this.page.url()}). Picking Author is not sticking ` +
        'for this account.',
    );
  }
}
