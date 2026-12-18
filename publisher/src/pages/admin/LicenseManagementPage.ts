import { Locator, Page, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import { envConfig } from '../../config/environment.config';
import { Logger } from '@utils/logger';
import { TestHelper } from '@helpers/TestHelper';
import { licenseTabs, licenseTabOrder, LicenseTabKey, SearchableLicenseColumn } from 'src/data/testData';

export interface LicenseRow {
  status?: string;
  journalTitle?: string;
  title?: string;
  manuscriptId?: string;
  author?: string;
  affiliation?: string;
  guid?: string;
}

export class LicenseManagementPage extends BasePage {

  // Dialog Locators
  private readonly popupDialog: Locator;
  private readonly acceptAllButton: Locator;

  // Active Panel Locators (panel-aware — resolve to whichever tab is active)
  private readonly activePanel: Locator;
  private readonly activePanelRows: Locator;
  private readonly activePanelFooter: Locator;
  private readonly emptyStateRow: Locator;
  private readonly nextPageLink: Locator;
  private readonly searchInput: Locator;
  private readonly tagFilterCheckbox: Locator;
  private readonly tagFilterLabel: Locator;
  private readonly pageSizeButton: Locator;
  private readonly pageSizeOptions: Locator;
  private readonly prevPageLink: Locator;
  // Reset Publication (cleanup so an article can be reused in the next run)
  private readonly resetConfirmButton: Locator;

  constructor(page: Page) {
    const config = envConfig.getConfig();
    super(page, `${config.baseUrl}licensemanagement`);

    // "Reset" submit button inside the fancybox confirmation dialog
    // (form _Function=RESETPUBLICATIONPUBLISHINGOPTIONS).
    this.resetConfirmButton = page
      .locator('.fancybox-opened button.chronosBtn')
      .filter({ hasText: /^\s*reset\s*$/i })
      .first();

    // Dialog Locators
    this.popupDialog = page.locator(`#cmpbox #cmpboxcontent`);
    this.acceptAllButton = page.locator(`#cmpwelcomebtnyes a[role='button']`);

    // Active Panel Locators
    this.activePanel = page.locator(`div.tab.active`);
    this.activePanelRows = this.activePanel.locator(`div[class*='fixed-table-body'] tbody tr:not(.no-records-found)`);
    this.activePanelFooter = this.activePanel.locator(`span.pagination-info`).first();
    this.emptyStateRow = this.activePanel.locator(`tr.no-records-found`);
    this.nextPageLink = this.activePanel.locator(`li.page-next a`).first();
    this.searchInput = this.activePanel.locator(`input[placeholder='Search']`).first();
    // 'Licence change requested' filter — custom-styled checkbox; the real input is
    // toggled by clicking its wrapping <label>.
    this.tagFilterCheckbox = this.activePanel.locator(`input.jsTagFilter`);
    this.tagFilterLabel = this.activePanel.locator(`label`).filter({ has: page.locator(`input.jsTagFilter`) }).first();
    // Pagination controls (bootstrap-table renders a top + bottom pager; use .first()).
    this.pageSizeButton = this.activePanel.locator(`.page-list button.dropdown-toggle`).first();
    this.pageSizeOptions = this.activePanel.locator(`.page-list .dropdown-menu li a`);
    this.prevPageLink = this.activePanel.locator(`li.page-pre a`).first();
  }

  //  PUBLIC METHODS — page validation

  async validatePage(): Promise<void> {
    await this.autoDismissConsentOverlay();
    await this.verifyUrl(/\/licensemanagement\/?(\?.*)?$/);
    await this.verifyValueYourPrivacyPopup();
    await expect(this.activePanelFooter).toBeVisible({ timeout: 60000 });
    Logger.info('Licence Management page validated');
  }

  //  PUBLIC METHODS — atomic getters / actions (composed step-by-step in the spec)

  async getActiveTabName(): Promise<string> {
    for (const key of licenseTabOrder) {
      const cls = (await this.tabListItem(key).getAttribute('class')) || '';
      if (/\bactive\b/.test(cls)) return licenseTabs[key].label;
    }
    throw new Error('No active licence tab found (expected one li.jsTab.active)');
  }

  async switchToTab(key: LicenseTabKey): Promise<void> {
    await this.tabLink(key).click();
    await expect(this.tabListItem(key)).toHaveClass(/active/, { timeout: 15000 });
    await expect(this.activePanelFooter).toBeVisible({ timeout: 30000 });
    Logger.info(`Switched to '${licenseTabs[key].label}' tab`);
  }
  
  async getTabBadgeCount(key: LicenseTabKey): Promise<number> {
    const text = ((await this.tabBadge(key).textContent()) || '').trim();
    const n = parseInt(text.replace(/[^\d]/g, ''), 10);
    return Number.isFinite(n) ? n : 0;
  }

  async getDisplayedRange(): Promise<{ from: number; to: number; total: number }> {
    await this.activePanelFooter.waitFor({ state: 'visible', timeout: 30000 });
    const text = ((await this.activePanelFooter.textContent()) || '').trim();
    const match = text.match(/(\d+)\s*to\s*(\d+)\s*of\s*(\d+)/i);
    if (!match) throw new Error(`Could not parse range from footer: "${text}"`);
    return { from: parseInt(match[1], 10), to: parseInt(match[2], 10), total: parseInt(match[3], 10) };
  }

  async getActivePanelFooterTotal(): Promise<number> {
    return (await this.getDisplayedRange()).total;
  }

  async clickNextPage(): Promise<void> {
    const before = await this.getDisplayedRange();
    await this.nextPageLink.click();
    await expect
      .poll(async () => (await this.getDisplayedRange()).from, { timeout: 15000 })
      .not.toBe(before.from);
  }

  async clickPrevPage(): Promise<void> {
    const before = await this.getDisplayedRange();
    await this.prevPageLink.click();
    await expect
      .poll(async () => (await this.getDisplayedRange()).from, { timeout: 15000 })
      .not.toBe(before.from);
  }

  async collectArticleIdsAcrossPages(): Promise<string[]> {
    const ids = new Set<string>();
    const safetyCap = 500;
    for (let page = 0; page < safetyCap; page++) {
      for (const id of await this.getArticleIdsOnActiveTab()) ids.add(id);
      const { to, total } = await this.getDisplayedRange();
      if (to >= total) {
        Logger.info(`Collected ${ids.size} article id(s) across ${page + 1} page(s)`);
        return [...ids];
      }
      await this.clickNextPage();
    }
    throw new Error(`Exceeded ${safetyCap}-page safety cap while collecting article ids — possible pagination loop`);
  }

  async getCurrentPageSize(): Promise<number> {
    await expect(this.pageSizeButton).toBeVisible({ timeout: 15000 });
    const text = ((await this.pageSizeButton.textContent()) || '').trim();
    const match = text.match(/(\d+)/);
    if (!match) throw new Error(`Could not parse page size from dropdown button: "${text}"`);
    return parseInt(match[1], 10);
  }

  /** The records-per-page options (de-duplicated — the top and bottom pagers repeat them). */
  async getAvailablePageSizes(): Promise<number[]> {
    await this.pageSizeButton.click();
    await expect(this.pageSizeOptions.first()).toBeVisible({ timeout: 5000 });
    const labels = await this.pageSizeOptions.allTextContents();
    await this.pageSizeButton.click();
    const sizes = labels
      .map((t) => parseInt((t.match(/\d+/) || ['0'])[0], 10))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (!sizes.length) throw new Error(`No numeric page-size options parsed from: [${labels.join(', ')}]`);
    return [...new Set(sizes)].sort((a, b) => a - b);
  }

  async isPageSizeDropdownVisible(): Promise<boolean> {
    return await this.pageSizeButton.isVisible().catch(() => false);
  }

  async setPageSize(size: number): Promise<void> {
    const total = (await this.getDisplayedRange()).total;
    await this.pageSizeButton.click();
    await expect(this.pageSizeOptions.first()).toBeVisible({ timeout: 5000 });
    await this.pageSizeOptions.filter({ hasText: new RegExp(`^\\s*${size}\\s*$`) }).first().click();
    const expectedVisible = Math.min(size, total);
    await expect
      .poll(async () => await this.getVisibleRowCount(), { timeout: 30000 })
      .toBe(expectedVisible);
    Logger.info(`Page size set to ${size} (visible ${expectedVisible} = min(${size}, ${total}))`);
  }

  /** Page to the last page using the footer range (to >= total) as the stop — immune
   *  to the prev/next wrap bug, with a hard safety cap. */
  async navigateToLastPage(): Promise<void> {
    const safetyCap = 500;
    for (let i = 0; i < safetyCap; i++) {
      const { to, total } = await this.getDisplayedRange();
      if (to >= total) return;
      await this.clickNextPage();
    }
    throw new Error(`Could not reach last page within ${safetyCap} clicks — possible pagination loop`);
  }

  /** Unique article GUIDs of the rows on the active tab, read from each row's
   *  `/publication/{guid}/` links (title link + Manage-licence link share the guid).
   *  Lean (single DOM read) so it stays fast when paged across many pages on Dev. */
  async getArticleIdsOnActiveTab(): Promise<string[]> {
    const hrefs = await this.activePanelRows
      .locator(`a[href*='/publication/']`)
      .evaluateAll((els) => els.map((e) => e.getAttribute('href') || ''));
    const ids = new Set<string>();
    for (const href of hrefs) {
      const guid = this.parseGuid(href);
      if (guid) ids.add(guid);
    }
    return [...ids];
  }

  /** Typed extraction of all rows visible on the active tab, read in ONE atomic DOM
   *  pass. A per-cell, per-row read is too slow (~20-30s for a full page) and races
   *  the table's re-render when a search/filter settles mid-read — which detaches the
   *  row locators and times out. A single evaluate always sees a consistent snapshot. */
  async getLicenseRows(): Promise<LicenseRow[]> {
    // Runs in the browser; DOM types aren't in tsconfig's lib, so `panel` is `any`.
    return await this.activePanel.evaluate((panel: any): LicenseRow[] => {
      const norm = (s: string | null): string => (s || '').replace(/\s+/g, ' ').trim();
      const headers: any[] = Array.from(panel.querySelectorAll(`div[class*='fixed-table-body'] table thead th`));
      const idx: Record<string, number> = {};
      headers.forEach((th: any, i: number) => {
        const field = th.getAttribute('data-field');
        if (field && idx[field] === undefined) idx[field] = i;
      });
      const cellAt = (tds: any[], field: string): any =>
        idx[field] !== undefined ? tds[idx[field]] : undefined;
      const lastParaText = (cell: any): string | undefined => {
        if (!cell) return undefined;
        const ps: any[] = Array.from(cell.querySelectorAll('p'));
        return ps.length ? (norm(ps[ps.length - 1].textContent) || undefined) : undefined;
      };

      const rows: any[] = Array.from(panel.querySelectorAll(`div[class*='fixed-table-body'] tbody tr:not(.no-records-found)`));
      return rows.map((tr: any): LicenseRow => {
        const tds: any[] = Array.from(tr.querySelectorAll('td'));
        const titleCell = cellAt(tds, 'title');
        const titleLink = titleCell ? titleCell.querySelector(`a[href*='/publication/']`) : null;
        const authorCell = cellAt(tds, 'author');
        const strong = authorCell ? authorCell.querySelector('strong') : null;
        const statusCell = cellAt(tds, 'status');
        const journalCell = cellAt(tds, 'journaltitle');
        const href: string = titleLink ? (titleLink.getAttribute('href') || '') : '';
        const guidMatch = href.match(/\/publication\/([0-9a-fA-F-]{36})/);
        return {
          status: statusCell ? norm(statusCell.textContent) : undefined,
          journalTitle: journalCell ? norm(journalCell.textContent) : undefined,
          title: titleLink ? norm(titleLink.textContent) : (titleCell ? norm(titleCell.textContent) : undefined),
          manuscriptId: lastParaText(titleCell),
          author: strong ? norm(strong.textContent) : (authorCell ? norm(authorCell.textContent) : undefined),
          affiliation: lastParaText(authorCell),
          guid: guidMatch ? guidMatch[1].toUpperCase() : undefined,
        };
      });
    });
  }

  async getVisibleRowCount(): Promise<number> {
    return await this.activePanelRows.count();
  }

  async captureBaselineRowCount(): Promise<number> {
    await expect(this.activePanelRows.first()).toBeVisible({ timeout: 15000 });
    const count = await this.getVisibleRowCount();
    expect(count, 'Baseline visible row count should be > 0').toBeGreaterThan(0);
    Logger.info(`Baseline visible row count captured: ${count}`);
    return count;
  }

  async typeSearch(query: string): Promise<void> {
    await this.searchInput.fill(query);
    await this.searchInput.press('Enter');
    Logger.info(`Search submitted: "${query}"`);
  }

  async clearSearch(): Promise<void> {
    await this.searchInput.fill('');
    await this.searchInput.press('Enter');
    Logger.info('Search cleared');
  }

  /** Pick a real value from the given column, search by it, wait for the filter to
   *  apply, and return the query used — one method covers every searchable column. */
  async applyColumnSearch(column: SearchableLicenseColumn): Promise<string> {
    const rawValue = await this.pickValueFromColumn(column);
    const query = this.toSafeSearchQuery(rawValue);
    if (!query) throw new Error(`Picked "${column}" value "${rawValue}" yields no usable search query`);
    const preFilterCount = await this.getVisibleRowCount();
    Logger.info(`Searching "${column}" by "${query}" (raw="${rawValue}", pre-filter rows: ${preFilterCount})`);
    await this.typeSearch(query);
    await this.waitForFilterToApply(query, preFilterCount);
    return query;
  }

  async isTagFilterChecked(): Promise<boolean> {
    return await this.tagFilterCheckbox.isChecked();
  }

  /** Toggle the 'Licence change requested' filter to the desired state (idempotent).
   *  The real checkbox is custom-styled, so it is driven by clicking its <label>. */
  async setTagFilter(enabled: boolean): Promise<void> {
    if ((await this.isTagFilterChecked()) === enabled) return;
    await this.tagFilterLabel.click();
    await expect(this.tagFilterCheckbox).toBeChecked({ checked: enabled, timeout: 10000 });
    Logger.info(`'Licence change requested' filter ${enabled ? 'enabled' : 'disabled'}`);
  }

  /** Count visible rows that carry the 'Licence change requested' tag chip. */
  async countRowsWithChangeRequestedTag(): Promise<number> {
    let count = 0;
    for (const row of await this.activePanelRows.all()) {
      const text = (await row.textContent()) || '';
      if (/licence change requested/i.test(text)) count++;
    }
    return count;
  }

  /** COL-1607: every "Licence Agreement" link on the active tab, each as its article title and
   *  the link href (a stored dynamic.aspx URL vs the template PDFRequestHandler.ashx URL). Read
   *  in one atomic DOM pass, like getLicenseRows, so it stays fast and race-free. */
  async getLicenceAgreementLinks(): Promise<{ title: string; href: string }[]> {
    return await this.activePanelRows.evaluateAll((trs: any[]) => {
      const out: { title: string; href: string }[] = [];
      for (const tr of trs) {
        const a = Array.from(tr.querySelectorAll('a')).find((x: any) => /licen[sc]e agreement/i.test(x.textContent || ''));
        if (!a) continue;
        const titleLink = tr.querySelector(`a[href*='/publication/']`);
        out.push({
          title: ((titleLink?.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 60),
          href: (a as any).getAttribute('href') || '',
        });
      }
      return out;
    });
  }

  //  PUBLIC VERIFIERS — atomic assertions (one assertion each, composed in the spec)

  async verifyActiveTab(actualLabel: string, expectedLabel: string): Promise<void> {
    expect(actualLabel, `Active tab should be '${expectedLabel}', got '${actualLabel}'`).toBe(expectedLabel);
    Logger.info(`Active tab confirmed: '${expectedLabel}'`);
  }

  async verifyBadgeMatchesFooterTotal(tabLabel: string, badge: number, footerTotal: number): Promise<void> {
    expect(
      footerTotal,
      `'${tabLabel}' badge (${badge}) should equal the displayed footer total (${footerTotal})`
    ).toBe(badge);
    Logger.info(`'${tabLabel}' badge ${badge} = footer total ${footerTotal} ✓`);
  }

  async verifyIsSubsetOf(
    subset: string[],
    superset: string[],
    subLabel: string,
    superLabel: string
  ): Promise<void> {
    expect(subset.length, `'${subLabel}' should have at least one article to compare`).toBeGreaterThan(0);
    const superSet = new Set(superset);
    const missing = subset.filter((id) => !superSet.has(id));
    expect(
      missing,
      `Every '${subLabel}' article should also appear in '${superLabel}'; missing: [${missing.join(', ')}]`
    ).toEqual([]);
    Logger.info(`All ${subset.length} '${subLabel}' article(s) appear in '${superLabel}' (${superset.length} total) ✓`);
  }

  async verifyAtLeastOneResult(query: string): Promise<void> {
    await expect(this.activePanelRows.first()).toBeVisible();
    const count = await this.getVisibleRowCount();
    expect(count, `Expected at least one row matching "${query}"`).toBeGreaterThan(0);
    Logger.info(`Search "${query}" returned ${count} row(s)`);
  }

  async verifyARowMatchesColumn(query: string, column: SearchableLicenseColumn): Promise<void> {
    const field = this.columnToField(column);
    const needle = query.toLowerCase();
    const rows = await this.getLicenseRows();
    const matched = rows.some((row) => (row[field] ?? '').toLowerCase().includes(needle));
    expect(
      matched,
      `No visible row's ${column} contains "${query}" (inspected ${rows.length} row(s))`
    ).toBe(true);
    Logger.info(`A visible row's ${column} contains "${query}" ✓`);
  }

  async verifyEmptyState(): Promise<void> {
    await expect(this.emptyStateRow).toBeVisible();
    await expect(this.emptyStateRow).toContainText(/No matching records found/i);
    Logger.info('Empty state verified — "No matching records found"');
  }

  async verifyRowCountEquals(expected: number, opts?: { timeout?: number }): Promise<void> {
    await expect(this.activePanelRows).toHaveCount(expected, opts);
    Logger.info(`Visible row count equals ${expected}`);
  }

  async verifyRowCountAtMost(baseline: number, opts?: { timeout?: number }): Promise<void> {
    await expect
      .poll(async () => await this.getVisibleRowCount(), { timeout: opts?.timeout ?? 15000 })
      .toBeLessThanOrEqual(baseline);
    Logger.info(`Visible row count ≤ baseline ${baseline}`);
  }

  async verifyOnlyChangeRequestedRowsShown(): Promise<void> {
    const total = await this.getVisibleRowCount();
    const tagged = await this.countRowsWithChangeRequestedTag();
    expect(total, 'Filter should leave at least one tagged row visible').toBeGreaterThan(0);
    expect(
      tagged,
      `All ${total} visible row(s) should carry the 'Licence change requested' tag, but only ${tagged} do`
    ).toBe(total);
    Logger.info(`All ${total} visible row(s) carry the 'Licence change requested' tag ✓`);
  }

  async verifyVisibleCountMatchesPageSize(visibleCount: number, pageSize: number, total: number): Promise<void> {
    const expected = Math.min(pageSize, total);
    expect(
      visibleCount,
      `Visible rows (${visibleCount}) should equal min(pageSize ${pageSize}, total ${total}) = ${expected}`
    ).toBe(expected);
    Logger.info(`Visible rows ${visibleCount} = min(${pageSize}, ${total}) = ${expected} ✓`);
  }

  async verifyFooterRangeMatchesPageSize(range: { from: number; to: number; total: number }, pageSize: number): Promise<void> {
    const span = range.to - range.from + 1;
    expect(
      span,
      `Footer range ${range.from}-${range.to} spans ${span} row(s); expected ≤ pageSize ${pageSize}`
    ).toBeLessThanOrEqual(pageSize);
    Logger.info(`Footer span ${range.from}-${range.to} (${span}) ≤ pageSize ${pageSize} ✓`);
  }

  async verifyPageSizeDropdownVisibility(rowCount: number, threshold: number, actualVisible: boolean): Promise<void> {
    const shouldShow = rowCount > threshold;
    expect(
      actualVisible,
      `With ${rowCount} row(s) and a smallest page size of ${threshold}, the records-per-page dropdown should be ${shouldShow ? 'shown' : 'hidden'}`
    ).toBe(shouldShow);
    Logger.info(`Dropdown ${actualVisible ? 'shown' : 'hidden'} for ${rowCount} row(s) (threshold ${threshold}) ✓`);
  }

  async verifyFooterStartsAt(expectedFrom: number): Promise<void> {
    const range = await this.getDisplayedRange();
    expect(range.from, `Footer 'from' should be ${expectedFrom} (got ${range.from}-${range.to} of ${range.total})`).toBe(expectedFrom);
    Logger.info(`Footer starts at ${expectedFrom} ✓`);
  }

  async verifyFirstRowDiffersFrom(previousId: string): Promise<void> {
    const ids = await this.getArticleIdsOnActiveTab();
    expect(ids.length, 'Need at least one row to compare page continuity').toBeGreaterThan(0);
    expect(
      ids[0],
      `First row of the new page must differ from the previous page's boundary row (${previousId}) — a row appearing on two pages breaks continuity`
    ).not.toBe(previousId);
    Logger.info(`Page boundary clean: first row '${ids[0]}' ≠ previous '${previousId}' ✓`);
  }

  async verifyFooterRangeEquals(expected: { from: number; to: number; total: number }): Promise<void> {
    const actual = await this.getDisplayedRange();
    expect(actual, `Footer should restore to ${expected.from}-${expected.to} of ${expected.total}`).toEqual(expected);
    Logger.info(`Footer restored to ${expected.from}-${expected.to} of ${expected.total} ✓`);
  }

  async verifyRowOrderUnchanged(expectedIds: string[]): Promise<void> {
    const actual = await this.getArticleIdsOnActiveTab();
    expect(actual, 'Row order/content changed after paging back to the page').toEqual(expectedIds);
    Logger.info(`Row order unchanged across ${expectedIds.length} row(s) ✓`);
  }

  /** Click 'Previous' on the first page and assert the range does NOT change (the
   *  control should be inert). On this app it currently WRAPS to the last page, so the
   *  test carries a test.fail annotation until the boundary bug is fixed. */
  async verifyPrevButtonInertOnFirstPage(): Promise<void> {
    const before = await this.getDisplayedRange();
    expect(before.from, 'Test assumes the table is on the first page').toBe(1);
    await this.prevPageLink.click();
    await this.waitForFooterToSettle();
    const after = await this.getDisplayedRange();
    expect(
      after,
      `'Previous' on the first page changed the range from ${before.from}-${before.to} to ${after.from}-${after.to} — it wraps to the last page instead of staying inert`
    ).toEqual(before);
    Logger.info(`'Previous' inert on first page ✓`);
  }

  async verifyNextButtonInertOnLastPage(): Promise<void> {
    const before = await this.getDisplayedRange();
    expect(before.to, 'Test assumes the table is on the last page').toBe(before.total);
    await this.nextPageLink.click();
    await this.waitForFooterToSettle();
    const after = await this.getDisplayedRange();
    expect(
      after,
      `'Next' on the last page changed the range from ${before.from}-${before.to} to ${after.from}-${after.to} — it wraps to the first page instead of staying inert`
    ).toEqual(before);
    Logger.info(`'Next' inert on last page ✓`);
  }

  //  PUBLIC METHODS — Reset Publication (cleanup)

  /**
   * Reset a publication so its article can be reused next run. Searches for the article
   * (a unique term, e.g. its Manuscript ID), validates the matching row, clicks its
   * "Reset Publication" link, and confirms in the dialog. There is NO success message —
   * the page refreshes to the default table with the search cleared.
   */
  async resetPublication(search: string, expectedMatch?: string | RegExp): Promise<void> {
    // Reset from a clean page each attempt. If one attempt fails (e.g. a transient overlay/render
    // glitch), reload License Management and try once more before giving up — so a single hiccup
    // doesn't leave the article un-reset.
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await this.attemptReset(search, expectedMatch);
        return;
      } catch (e) {
        if (attempt === 2) throw e;
        Logger.warn(`Reset attempt ${attempt} failed for "${search}" (${(e as Error).message.split('\n')[0]}) — reloading and retrying`);
        await this.navigate().catch(() => {});          // plain reload — keeps the current context's session (works for primary AND the secondary publisher)
        await this.dismissPrivacyPopup().catch(() => {});
        await this.validatePage().catch(() => {});
      }
    }
  }

  private async attemptReset(search: string, expectedMatch?: string | RegExp): Promise<void> {
    // The legacy (non-Vue/React) table keeps re-rendering briefly after the footer + first row
    // appear, so searching too early filters STALE rows. Wait for it to settle, then a short
    // buffer, before typing the search.
    await expect(this.activePanelRows.first(), 'Licence table did not load before search').toBeVisible({ timeout: 60000 });
    await this.waitForFooterToSettle({ timeout: 10000 }).catch(() => {});
    await this.page.waitForTimeout(2000);

    await this.typeSearch(search);
    await expect(this.activePanelRows.first(), `No row after searching "${search}"`).toBeVisible({ timeout: 30000 });

    const re = expectedMatch == null
      ? null
      : (expectedMatch instanceof RegExp
        ? expectedMatch
        : new RegExp(expectedMatch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
    const targetRow = re ? this.activePanelRows.filter({ hasText: re }).first() : this.activePanelRows.first();
    await expect(targetRow, `Search "${search}" should show the target article (match ${re ?? 'first row'})`).toBeVisible();

    const jconfirmConfirm = this.page.locator('.jconfirm .jconfirm-buttons button').filter({ hasText: /^\s*confirm\s*$/i }).first();

    // Belt-and-suspenders: clear any dialog/backdrop left open by a prior reset.
    await this.clearBlockingOverlays();

    const resetLink = targetRow.locator('a.triggerResetPublicationPublishingOptions');
    await expect(resetLink, 'Reset Publication link not found on the row').toBeVisible();
    await resetLink.scrollIntoViewIfNeeded().catch(() => {});
    // Fire the legacy <a>'s own click handler directly instead of a synthetic pointer click. A
    // leftover fancybox backdrop from the previous reset can sit on top of the link, and a normal
    // click then waits for "actionable" and times out (the reset flakiness). An in-page dispatch
    // can't be intercepted by an overlay, so the reset reliably fires.
    await resetLink.evaluate((el) => {
      // @ts-ignore - HTMLElement.click() exists in the browser context where this runs
      el.click();
    });

    // A confirmation dialog MAY or may not appear (fancybox "Reset" or jconfirm "confirm"). If it
    // does, confirm it; if not, the reset already went through. Wait for either, then close.
    await Promise.race([
      this.resetConfirmButton.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {}),
      jconfirmConfirm.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {}),
    ]);
    if (await this.resetConfirmButton.isVisible().catch(() => false)) await this.resetConfirmButton.click();
    if (await jconfirmConfirm.isVisible().catch(() => false)) await jconfirmConfirm.click();

    // Wait for the dialog AND its backdrop to fully close before returning, so the next reset starts clean.
    await this.clearBlockingOverlays();
    await this.activePanelFooter.waitFor({ state: 'visible', timeout: 60000 }).catch(() => {});
    Logger.info(`♻️  Reset publication (searched "${search}")`);
  }

  //  PRIVATE HELPERS — tab locators

  private tabLink(key: LicenseTabKey): Locator {
    return this.page.locator(`a[href='${licenseTabs[key].href}']`);
  }

  private tabListItem(key: LicenseTabKey): Locator {
    return this.page
      .locator(`li.jsTab`)
      .filter({ has: this.page.locator(`a[href='${licenseTabs[key].href}']`) })
      .first();
  }

  private tabBadge(key: LicenseTabKey): Locator {
    return this.tabLink(key).locator(`.number`);
  }

  //  PRIVATE HELPERS — row extraction & search

  private parseGuid(href: string): string | undefined {
    const match = href.match(/\/publication\/([0-9a-fA-F-]{36})/);
    return match ? match[1].toUpperCase() : undefined;
  }

  private columnToField(column: SearchableLicenseColumn): keyof LicenseRow {
    const map: Record<SearchableLicenseColumn, keyof LicenseRow> = {
      'Title': 'title',
      'Journal title': 'journalTitle',
      'Manuscript ID': 'manuscriptId',
      'Corresponding Author': 'author',
    };
    return map[column];
  }

  private async pickValueFromColumn(column: SearchableLicenseColumn): Promise<string> {
    const field = this.columnToField(column);
    const values = (await this.getLicenseRows())
      .map((row) => row[field])
      .filter((value): value is string => !!value && value.trim().length > 0);
    if (!values.length) {
      throw new Error(`Column "${column}" has no non-empty value among the visible rows to search by`);
    }
    return values[TestHelper.generateRandomNumber(0, values.length - 1)];
  }

  private toSafeSearchQuery(value: string): string {
    const collapsed = value.replace(/\s+/g, ' ').trim();
    const capped = collapsed.substring(0, 20);
    return capped.replace(/[^\w\s]+$/g, '').trim();
  }

  private async waitForFilterToApply(query: string, preFilterCount: number): Promise<void> {
    const needle = query.toLowerCase();
    await expect
      .poll(
        async () => {
          if (await this.emptyStateRow.isVisible().catch(() => false)) return 'no-match';
          const count = await this.activePanelRows.count();
          if (count === 0) return 'pending';
          if (count !== preFilterCount) return 'count-changed';
          const firstRowText = ((await this.activePanelRows.first().textContent()) || '').toLowerCase();
          return firstRowText.includes(needle) ? 'matched' : 'pending';
        },
        { intervals: [200, 300, 500, 500, 1000, 1000, 1500, 2000], timeout: 25000 }
      )
      .not.toBe('pending');
  }

  private async waitForFooterToSettle(opts?: { timeout?: number }): Promise<void> {
    let lastSeen: string | null = null;
    await expect
      .poll(
        async () => {
          const current = (await this.activePanelFooter.textContent().catch(() => '')) || '';
          if (!current) return 'pending';
          const stable = current === lastSeen;
          lastSeen = current;
          return stable ? 'stable' : 'changing';
        },
        { intervals: [200, 250, 300, 500, 500, 800, 1000], timeout: opts?.timeout ?? 5000 }
      )
      .toBe('stable');
  }

  /**
   * Dismiss any leftover confirmation dialog or fancybox backdrop sitting on top of the page. A
   * stale overlay is what intercepts the next reset-link click (surfacing as a 30s click timeout),
   * so we clear it via the fancybox close control + Escape and wait for it to hide.
   */
  private async clearBlockingOverlays(): Promise<void> {
    const overlays = this.page.locator('.jconfirm, .fancybox-overlay, .fancybox-opened');
    const closeControls = this.page.locator('.fancybox-close, .fancybox-item.fancybox-close');
    for (let attempt = 0; attempt < 3; attempt++) {
      if (!(await overlays.first().isVisible().catch(() => false))) return;
      if (await closeControls.first().isVisible().catch(() => false)) {
        await closeControls.first().click({ timeout: 3000 }).catch(() => {});
      }
      await this.page.keyboard.press('Escape').catch(() => {});
      await overlays.first().waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    }
  }

  //  PRIVATE HELPERS — privacy popup

  private async autoDismissConsentOverlay(): Promise<void> {
    await this.page.addLocatorHandler(
      this.page.locator(`#cmpbox`),
      async () => {
        await this.page.locator(`#cmpwelcomebtnyes`).click({ timeout: 5000 }).catch(() => {});
      },
      { noWaitAfter: true }
    );
  }

  private async verifyValueYourPrivacyPopup(): Promise<void> {
    const isPopupVisible = await this.isVisible(this.popupDialog).catch(() => false);
    if (isPopupVisible) {
      Logger.info('Privacy popup detected — accepting');
      await this.click(this.acceptAllButton);
      await this.waitForElementHidden(this.popupDialog);
      Logger.info('Privacy popup accepted and dismissed');
    } else {
      Logger.info('No privacy popup detected on page load');
    }
  }

}
