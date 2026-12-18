import { Page, Locator } from '@playwright/test';
import { BasePage } from '../BasePage';

export default class Home extends BasePage {
  // Selectors
  private static readonly HOME_SELECTORS = {
    startSubmissionBtn: 'a[data-element-name="start submission"]',
  } as const;

  // The single logged-out entry point on /app/home. It renders as
  // "Login/Register" and covers BOTH actions — there is no separate "Create an
  // account" link any more (it disappeared on 2026-10-02; registration is now
  // reached via the login page's Register tab, see Login.clickCreateAccount).
  // It is duplicated in a hidden mobile nav as "Log In", so target the
  // accessible name below — it matches the visible link only.
  private static readonly LINK_NAMES = {
    logIn: 'Log in to your account',
  } as const;

  private static readonly ROLES = {
    link: 'link' as const,
  } as const;

  // Locator instances
  private readonly startSubmissionBtn: Locator;
  private readonly logInLink: Locator;

  constructor(page: Page) {
    super(page);
    this.startSubmissionBtn = page.locator(
      Home.HOME_SELECTORS.startSubmissionBtn,
    );
    this.logInLink = page.getByRole(Home.ROLES.link, {
      name: Home.LINK_NAMES.logIn,
    });
  }

  // Getters
  getStartSubmissionBtn() {
    return this.startSubmissionBtn;
  }

  getLogInLink() {
    return this.logInLink;
  }

  // Actions
  async clickStartSubmission() {
    await this.startSubmissionBtn.click();
  }

  async clickLogIn() {
    await this.logInLink.click();
  }

}
