import { Page, Locator, expect } from '@playwright/test';
import * as fs from 'fs';
import { AuthHelper } from '../helpers/AuthHelper';

// Tracks which pages (browser contexts) have already accepted the consent dialog, so we only
// wait for / dismiss it once per context. Keyed by Page so a fresh test (fresh context, consent
// cookie gone) re-handles it correctly instead of wrongly skipping.
const consentHandledPages = new WeakMap<Page, boolean>();

export abstract class BasePage {
  protected page: Page;
  protected url: string;

  constructor(page: Page, url: string = '') {
    this.page = page;
    this.url = url;
  }

  async navigate(): Promise<void> {
    if (!this.url) {
      throw new Error('URL not defined for this page');
    }
    await this.page.goto(this.url, { waitUntil: 'domcontentloaded' });
  }

  async getTitle(): Promise<string> {
    return await this.page.title();
  }

  async getUrl(): Promise<string> {
    return this.page.url();
  }

  async waitForPageLoad(): Promise<void> {
    await this.waitForPageReady();
  }

  protected async waitForPageReady(): Promise<void> {
    await this.page.waitForLoadState('domcontentloaded');
  }

  /** Dismiss the "We Value Your Privacy!" consent dialog by clicking ACCEPT ALL, if present. */
  async dismissPrivacyPopup(): Promise<void> {
    if (consentHandledPages.get(this.page)) return
    const popup = this.page.locator("div[id='cmpbox']")
    const appeared = await popup.waitFor({ state: 'visible', timeout: 2500 }).then(() => true).catch(() => false)
    if (!appeared) return
    console.log('🍪 Consent dialog detected — accepting all')

    // 1) Playwright click on the ACCEPT ALL control (getByRole / class both pierce open shadow DOM).
    const accept = this.page
      .getByRole('button', { name: /accept all/i })
      .or(this.page.locator('a.cmpboxbtnyes'))
      .first()
    await accept.click({ timeout: 5000 }).catch(() => {})

    if (await popup.isVisible().catch(() => false)) {
      await this.page.evaluate(() => {
        // @ts-ignore - DOM globals exist in the browser context where this runs
        const host = document.querySelector('#cmpwrapper')
        // @ts-ignore
        const root = host && host.shadowRoot
        // @ts-ignore
        const btn = (root && root.querySelector('.cmpboxbtnyes')) || document.querySelector('.cmpboxbtnyes')
        // @ts-ignore
        if (btn) btn.click()
      }).catch(() => {})
    }

    const hidden = await popup.waitFor({ state: 'hidden', timeout: 4000 }).then(() => true).catch(() => false)
    if (hidden) {
      consentHandledPages.set(this.page, true) // accepted for this context — skip future waits
      console.log('🍪 Consent dialog dismissed')
    } else {
      console.warn('🍪 Consent dialog still visible after Accept All attempts')
    }

    // ACCEPT ALL is an <a href="#">, so the click can leave a trailing "#" fragment on the URL
    // (e.g. /researchers#), which then fails strict `toHaveURL` checks. Strip it.
    await this.page
      // @ts-ignore - location/history exist in the browser context where this runs
      .evaluate(() => { if (location.hash) history.replaceState(null, '', location.pathname + location.search) })
      .catch(() => {})
  }

  protected async safeText(locator: Locator): Promise<string> {
    const count = await locator.count()
    if (count === 0) return 'Not yet available'
    return (await locator.textContent())?.trim() ?? 'Not yet available'
  }

  async click(locator: Locator): Promise<void> {
    await locator.click();
  }

  async clickByText(text: string): Promise<void> {
    const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    await this.page.getByText(new RegExp(`^\\s*${escaped}\\s*$`, 'i')).first().click()
  }

  async getRowByName(tableRow: Locator, tableCell: Locator,name: string) {
    return tableRow.filter({
    has: tableRow.locator('td', { hasText: name }) // td scoped inside row
  });
  }

  async getCellText(text: string, locator: Locator): Promise<boolean>{
    const cell = this.page.getByText(text)
    const row = cell.locator('xpath=ancestor::tr');
    const cells = await row.locator(locator).textContent();
    return cells == 'true' ? true : false
  }

  async toggleCheckbox(element: Locator, index: number): Promise<void> {
    const checkbox = element.nth(index)
    await this.click(checkbox)
  }

  async verifyCheckboxUnchecked(element: Locator, index: number): Promise<void> {
    const checkbox = element.nth(index)
    const input = checkbox.locator("input[type='checkbox']")
    if (await input.count() > 0) {
      await expect(input.first()).not.toBeChecked()
    } else {
      await expect(checkbox).not.toBeChecked()
    }
  }

  async clickElementByRoleAndText(role: string, text: string){
    await this.page.getByRole(role as any, { name: new RegExp(`^${text}$`, 'i') }).click()
  }

  async checkTitleExist(text: string): Promise<boolean>{
    const count = await this.page.getByText(new RegExp(text, 'i'))
    .count();
    return count > 0;
  }

  async checkTitleDuplicate(text: string){
    const count = await this.page.getByText(text)
    .count()
    return count
  }

  async fill(locator: Locator, text: string): Promise<void> {
    await locator.fill(text);
  }

  async type(locator: Locator, text: string, delay: number = 50): Promise<void> {
    await locator.pressSequentially(text, { delay });
  }

  async clearSearch(locator: Locator): Promise<void>{
    await locator.fill("")
  }

  async getText(locator: Locator): Promise<string> {
    return await locator.textContent() || '';
  }

  async isVisible(locator: Locator): Promise<boolean> {
    return await locator.isVisible();
  }

  async isEnabled(locator: Locator): Promise<boolean> {
    return await locator.isEnabled();
  }

  async waitForElementVisible(locator: Locator, timeout: number = 5000): Promise<void> {
    await locator.waitFor({ state: 'visible', timeout });
  }

  async waitForElementHidden(locator: Locator, timeout: number = 5000): Promise<void> {
    await locator.waitFor({ state: 'hidden', timeout });
  }

  async scrollToElement(locator: Locator): Promise<void> {
    await locator.scrollIntoViewIfNeeded();
  }

  async selectDropdown(locator: Locator, displayBlock: Locator, value: string): Promise<void> {
    await expect(locator).toBeVisible()
    await locator.click()
    await expect(displayBlock).toBeVisible()
    const option = this.page.getByRole('option', { name: value })
    await expect(option).toBeVisible()
    await option.click()

  }

  async getDropdownOptions(optionMenuList: Locator, optionsLocator: Locator): Promise<string[]> {
    await expect(optionMenuList).toBeVisible()
    const options = await optionMenuList.locator(optionsLocator).allTextContents();
    return options.map(opt => opt.trim());
  }

  async selectOption(option: string): Promise<void> {
    await this.clickByText(option)
  }

  async checkCheckbox(locator: Locator): Promise<void> {
    if (!await locator.isChecked()) {
      await locator.check();
    }
  }

  async getSliderState(element: Locator, activeColor: string): Promise<boolean> {
      // 'rgb(42, 109, 157) when active
      // 'rgb(115, 115, 115)' when inactive
      const backgroundColor = await element.evaluate(
          // @ts-ignore
          el => getComputedStyle(el).backgroundColor
      );

      return backgroundColor === activeColor;
  }

  async uncheckCheckbox(locator: Locator): Promise<void> {
    if (await locator.isChecked()) {
      await locator.uncheck();
    }
  }

  async pressKey(key: string): Promise<void> {
    await this.page.keyboard.press(key);
  }

  async screenshot(path: string): Promise<void> {
    await this.page.screenshot({ path, fullPage: true });
  }

  async reload(): Promise<void> {
    await this.page.reload();
  }

  async goBack(): Promise<void> {
    await this.page.goBack();
  }

  async goForward(): Promise<void> {
    await this.page.goForward();
  }

  async verifyTitle(expectedTitle: string): Promise<void> {
    await expect(this.page).toHaveTitle(expectedTitle);
  }

  async verifyUrl(expectedUrl: string | RegExp): Promise<void> {
    await expect(this.page).toHaveURL(expectedUrl);
  }

  async verifyElementVisible(locator: Locator): Promise<void> {
    await expect(locator).toBeVisible();
  }

  async verifyElementHidden(locator: Locator): Promise<void> {
    await expect(locator).toBeHidden();
  }

  async verifyElementText(locator: Locator, expectedText: string | RegExp): Promise<void> {
    await expect(locator).toHaveText(expectedText);
  }

  async verifyElementContainsText(locator: Locator, expectedText: string): Promise<void> {
    await expect(locator).toContainText(expectedText);
  }

  async acceptDialog(): Promise<void> {
    this.page.on('dialog', async dialog => {
      await dialog.accept();
    });
  }

  async dismissDialog(): Promise<void> {
    this.page.on('dialog', async dialog => {
      await dialog.dismiss();
    });
  }

  async getDialogMessage(): Promise<string> {
    return new Promise((resolve) => {
      this.page.once('dialog', async dialog => {
        const message = dialog.message();
        await dialog.dismiss();
        resolve(message);
      });
    });
  }

  async getPseudoContent(element: Locator, index: number): Promise<String>{
    const contentValue = await element.nth(index).evaluate((el) => {
        // @ts-ignore - window exists in browser context where this function executes
        return window.getComputedStyle(el, '::before').getPropertyValue('content');
      });
    return contentValue
  }

  async performSearch(element: Locator, title: string): Promise<void> {
    await this.clearSearch(element);
    await element.fill(title);
  }

  async waitForAutocomplete(delay: number): Promise<void> {
    await this.page.waitForTimeout(delay);
  }

  async pollForSearchResults(table: Locator, noResult: Locator, searchTerm: string, timeout: number): Promise<void> {
      await expect.poll(
          async () => await this.hasSearchResults(table, noResult),
          {
              timeout,
              message: `Search results did not appear for "${searchTerm}" within ${timeout}ms`,
          }
      ).toBeTruthy();
  }

  async hasSearchResults(table: Locator, noResult: Locator): Promise<boolean> {
    const rowCount = await table.count();
    const noResultsVisible = await noResult.isVisible().catch(() => false);
    return rowCount > 0 || noResultsVisible;
  }

  async waitForTimeout(timeout: number): Promise<void> {
    await this.page.waitForTimeout(timeout);
  }

  async saveAuthState(): Promise<void> {
    const dashboardTimeout = process.env.CI ? 90000 : 45000
    await this.page.waitForURL((url) => url.pathname.includes('dashboard'), { timeout: dashboardTimeout });
    await this.page.waitForLoadState('domcontentloaded')
    await AuthHelper.saveAuthState(this.page.context())
    console.log('✅ Authentication state saved')
  }

  async reauthenticate(): Promise<void> {
    const { LoginPage } = await import('./LoginPage')
    const login = new LoginPage(this.page)
    await login.navigate()
    // If the UI session is still alive, navigating to the login URL redirects straight to the
    // dashboard and no form appears — only fill credentials when the form is actually shown.
    const formShown = await this.page.locator('#loginPassword')
      .waitFor({ state: 'visible', timeout: 5000 }).then(() => true).catch(() => false)
    if (formShown) {
      await login.loginWithDefaultCredentials()
      await login.saveAuthState() // waits for dashboard redirect + refreshes state.json
    } else {
      // Already authenticated at the UI level — just refresh state.json from the live context.
      await AuthHelper.saveAuthState(this.page.context())
    }
  }

  async navigateWithAuth(): Promise<void> {
    if (!AuthHelper.hasAuthState()) {
      throw new Error('No authentication state found. Please login and save auth state first.');
    }

    const authState = JSON.parse(fs.readFileSync(AuthHelper.getAuthStatePath(), 'utf-8'));

    if (authState.cookies) {
      await this.page.context().addCookies(authState.cookies);
    }

    const originsByUrl: Record<string, Array<{ name: string; value: string }>> = {};
    if (Array.isArray(authState.origins)) {
      for (const o of authState.origins) {
        if (o?.origin && Array.isArray(o.localStorage) && o.localStorage.length > 0) {
          originsByUrl[o.origin] = o.localStorage;
        }
      }
    }
    if (Object.keys(originsByUrl).length > 0) {
      await this.page.addInitScript((map: Record<string, Array<{ name: string; value: string }>>) => {
        // @ts-ignore - location/localStorage exist in browser context where this runs
        const items = map[location.origin];
        if (!items) return;
        for (const { name, value } of items) {
          // @ts-ignore - localStorage exists in browser context
          try { localStorage.setItem(name, value); } catch { /* quota / opaque origin */ }
        }
      }, originsByUrl);
    }

    const target = this.url || '/';
    await this.page.goto(target, { waitUntil: 'domcontentloaded', timeout: 120000 });
  }

}

