import { Page } from '@playwright/test';

export class BaseAuth {
  // Page instance
  protected readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  // Navigation actions
  async navigateTo(url: string) {
    // `domcontentloaded`, not the default `load`: these pages pull in Osano,
    // Clarity and a live-chat iframe, and `load` waits for every one of them,
    // so one slow third-party asset hangs the navigation itself. Seen in CI run
    // 40242896198 (2026-10-25) — `page.goto` burned the full 150s on
    // `waiting until "load"` and the retry never reached the form. Every caller
    // waits for what it actually needs straight afterwards, so nothing here
    // depends on sub-resources having finished. (`networkidle` is banned
    // repo-wide and is not the alternative.)
    await this.page.goto(url, { waitUntil: 'domcontentloaded' });
  }

  /**
   * Waits for the page to reach `url`.
   *
   * `timeout` is optional and left unset by default, so callers keep the
   * configured 150s navigation budget. Pass one when NOT arriving is an
   * expected outcome the caller handles — otherwise the wait spends the whole
   * budget proving something the caller was ready to be told in seconds (see
   * settleSignedOut in logout.spec.ts).
   */
  async waitForUrl(url: string | RegExp, timeout?: number) {
    await this.page.waitForURL(url, { timeout });
  }
}
