import { Locator, Page, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import { envConfig } from '../../config/environment.config';
import { Logger } from '@utils/logger';
import { TestHelper } from '@helpers/TestHelper';
import { invoiceStatus, invoiceTabOrder, InvoiceStatusKey, InvoiceActionLabel } from 'src/data/testData';

export interface InvoiceRow {
  status?: string;
  journalTitle?: string;
  articleTitle?: string;
  author?: string;
  invoiceId?: string;
  manuscriptId?: string;
  log?: string;
  team?: string;
  files?: string;
  actionText?: string;
  actionHref?: string;
  publicationId?: string;
  actionInvoiceId?: string;
}

export class InvoiceManagementPage extends BasePage {

  // Dialog Locators
  private readonly popupDialog: Locator
  private readonly acceptAllButton: Locator

  // Search Locators
  private readonly searchInput: Locator

  // Tab Locators
  private readonly allTab: Locator
  private readonly acceptedPendingInvoiceTab: Locator
  private readonly invoiceReceivedTab: Locator
  private readonly paymentPendingTab: Locator
  private readonly paymentCompletedTab: Locator
  private readonly cancelledTab: Locator
  private readonly tabCount: Locator
  private readonly activeTab: Locator

  // Invoice Table Locators
  private readonly invoiceTable: Locator
  private readonly invoiceTableRows: Locator
  private readonly invoiceTableCell: Locator
  private readonly totalRows: Locator

  // Active Panel Locators (panel-aware — resolve to whichever tab is active)
  private readonly activePanel: Locator
  private readonly activePanelTable: Locator
  private readonly activePanelRows: Locator
  private readonly activePanelHeaders: Locator
  private readonly activePanelSearchInput: Locator
  private readonly activePanelFooter: Locator
  private readonly emptyStateRow: Locator

  // Pagination Locators (bootstrap-table standard markup, scoped to active panel)
  private readonly paginationContainer: Locator
  private readonly pageListContainer: Locator
  private readonly pageSizeDropdownButton: Locator
  private readonly pageSizeOptions: Locator
  private readonly prevPageItem: Locator
  private readonly nextPageItem: Locator
  private readonly prevPageLink: Locator
  private readonly nextPageLink: Locator
  private readonly pageNumberItems: Locator
  private readonly publicationInputSelector = (publicationId: string) =>
    `input[data-publicationid='${publicationId}']`
  private readonly tagWidgetSelector = `div.bootstrap-tagsinput`
  private readonly tagTypeInputSelector = `input[type='text']`
  private readonly tagChipSelector = `span.tag`
  private readonly tagRemoveSelector = `[data-role='remove']`
  private readonly tagSaveEndpoint = `/post.aspx`              // add/remove persist here (form POST)

  constructor(page: Page) {
    const config = envConfig.getConfig();
    super(page, `${config.baseUrl}actionlist`);

    // Dialog Locators
    this.popupDialog = page.locator(`#cmpbox #cmpboxcontent`);
    this.acceptAllButton = page.locator(`#cmpwelcomebtnyes a[role='button']`);

    // Search Locators
    this.searchInput = page.locator(`#invoiceStatus7 input[placeholder='Search']`)

    // Tab Locators
    this.allTab = page.locator(`li[data-name='all invoices']`);
    this.acceptedPendingInvoiceTab = page.locator(`li[data-name='Accepted pending invoice']`);
    this.invoiceReceivedTab = page.locator(`li[data-name='Invoice received']`);
    this.paymentPendingTab = page.locator(`li[data-name='Payment pending']`);
    this.paymentCompletedTab = page.locator(`li[data-name='Payment completed']`);
    this.cancelledTab = page.locator(`li[data-name='Cancelled']`);
    this.tabCount = page.locator(`a span[class='number']`);
    this.activeTab = page.locator(`li.active[data-name]`).first();

    // Invoice Table Locators
    this.invoiceTable = page.locator(`#invoiceStatus7 div[class='fixed-table-body'] table`);
    this.invoiceTableRows = this.invoiceTable.locator(`tbody tr`);
    this.invoiceTableCell = this.invoiceTableRows.locator(`td`);
    this.totalRows = page.locator("#invoiceStatus7 span[class='pagination-info']")

    // Active Panel Locators
    this.activePanel = page.locator(`div.tab.active`);
    this.activePanelTable = this.activePanel.locator(`div[class*='fixed-table-body']`);
    this.activePanelRows = this.activePanel.locator(`div[class*='fixed-table-body'] tbody tr:not(.no-records-found)`);
    this.activePanelHeaders = this.activePanel.locator(`div[class*='fixed-table-body'] table thead th`);
    this.activePanelSearchInput = this.activePanel.locator(`input[placeholder='Search']`);
    this.activePanelFooter = this.activePanel.locator(`span[class='pagination-info']`).first();
    this.emptyStateRow = this.activePanel.locator(`tr.no-records-found`);

    this.paginationContainer = this.activePanel.locator(`.fixed-table-pagination`).first();
    this.pageListContainer = this.paginationContainer.locator(`.page-list`);
    this.pageSizeDropdownButton = this.pageListContainer.locator(`button.dropdown-toggle`);
    this.pageSizeOptions = this.pageListContainer.locator(`.dropdown-menu li a`);
    this.prevPageItem = this.paginationContainer.locator(`li.page-pre`);
    this.nextPageItem = this.paginationContainer.locator(`li.page-next`);
    this.prevPageLink = this.prevPageItem.locator(`a`);
    this.nextPageLink = this.nextPageItem.locator(`a`);
    this.pageNumberItems = this.paginationContainer.locator(`li.page-number`);
  }

  //  PUBLIC METHODS

  async validatePage(): Promise<void> {
    await this.verifyUrl(/\/actionlist\/?(\?.*)?$/);
    await this.verifyValueYourPrivacyPopup();
    await expect(this.activePanelRows.first()).toBeVisible({ timeout: 60000 });
  }

  async validatePageElements(): Promise<void> {
    await this.verifyElementVisible(this.allTab);
    await this.verifyElementVisible(this.acceptedPendingInvoiceTab);
    await this.verifyElementVisible(this.invoiceReceivedTab);
    await this.verifyElementVisible(this.paymentPendingTab);
    await this.verifyElementVisible(this.paymentCompletedTab);
    await this.verifyElementVisible(this.cancelledTab);
    await this.verifyElementVisible(this.searchInput);
    await this.verifyElementVisible(this.invoiceTable);
  }

  async validateDefaultAllTab(): Promise<void> {
    await this.verifyActiveTab('All');
    await this.verifyAllTabCountIsSum();
  }

  async validateStatusFilter(key: InvoiceStatusKey): Promise<void> {
    const label = invoiceStatus[key];

    await this.clickTab(key);
    await this.verifyActiveTab(key);

    const badgeCount = await this.getTabCount(key);
    Logger.info(`'${label}' tab badge count: ${badgeCount}`);

    if (badgeCount === 0) {
      await this.verifyEmptyStateInActiveTab();
      return;
    }

    const footerTotal = await this.getFooterTotalCount();
    expect(footerTotal, `'${label}' tab should render at least one row when badge=${badgeCount}`).toBeGreaterThan(0);
    if (footerTotal !== badgeCount) {
      Logger.warn(`'${label}' badge count ${badgeCount} ≠ footer total ${footerTotal} — possible data inconsistency on this env`);
    } else {
      Logger.info(`'${label}' badge ${badgeCount} matches footer ${footerTotal}`);
    }
  }

  async typeSearch(query: string): Promise<void> {
    await this.activePanelSearchInput.fill(query);
    await expect(this.activePanelSearchInput).toHaveValue(query, { timeout: 5000 });
    await this.activePanelSearchInput.press('Enter');
    await this.page.waitForTimeout(300);
    Logger.info(`Search submitted: "${query}"`);
  }

  async clearSearch(): Promise<void> {
    await this.activePanelSearchInput.fill('');
    await this.activePanelSearchInput.press('Enter');
    Logger.info('Search cleared');
  }

  async verifyEmptyStateInActiveTab(): Promise<void> {
    await expect(this.emptyStateRow).toBeVisible();
    await expect(this.emptyStateRow).toContainText('No matching records found');
    Logger.info('Empty state verified — "No matching records found" rendered');
  }

  async verifyRowOrderUnchanged(expectedOrder: InvoiceRow[]): Promise<void> {
    const actual = await this.getInvoiceRows();
    expect(
      actual,
      'Row order changed — table appears to have become sortable (regression)'
    ).toEqual(expectedOrder);
    Logger.info(`Row order unchanged across ${expectedOrder.length} row(s)`);
  }

  async applyColumnFilter(headerText: string): Promise<string> {
    const rawValue = await this.pickRandomCellWithValue(headerText);
    const query = this.toSafeSearchQuery(rawValue);
    if (!query) {
      throw new Error(`Picked value "${rawValue}" has no usable alphanumeric prefix to search by`);
    }
    const preFilterCount = await this.activePanelRows.count();
    Logger.info(`Filtering column "${headerText}" by "${query}" (raw="${rawValue}", pre-filter count: ${preFilterCount})`);
    await this.typeSearch(query);
    await this.waitForFilterToApply(query, preFilterCount);
    return query;
  }

  async verifyAtLeastOneSearchResult(query: string): Promise<void> {
    await expect(this.activePanelRows.first()).toBeVisible();
    const visibleRows = await this.activePanelRows.count();
    expect(visibleRows, `Expected at least 1 match for "${query}"`).toBeGreaterThan(0);
    Logger.info(`Search "${query}" returned ${visibleRows} row(s)`);
  }

  async verifyAtLeastOneRowMatchesInColumn(query: string, headerText: string): Promise<void> {
    const needle = query.toLowerCase();
    const field = this.headerToField(headerText);
    if (!field) {
      throw new Error(`No InvoiceRow field is mapped for header "${headerText}" — update headerToField()`);
    }
    const rows = await this.getInvoiceRows();
    const inspected: string[] = [];
    for (const [i, row] of rows.entries()) {
      const cell = row[field] ?? '';
      if (cell.toLowerCase().includes(needle)) {
        Logger.info(`Row ${i + 1}/${rows.length} ${field} contains "${query}" ✓`);
        return;
      }
      inspected.push(cell);
    }
    const preview = inspected.slice(0, 5).map((c) => JSON.stringify(c.substring(0, 40))).join(', ');
    expect(
      false,
      `No visible row's ${field} contains "${query}". Inspected ${rows.length} row(s); first 5 values: ${preview}`
    ).toBe(true);
  }

  async captureBaselineRowCount(): Promise<number> {
    await expect(this.activePanelRows.first()).toBeVisible();
    const baseline = await this.activePanelRows.count();
    expect(baseline, 'Baseline row count should be > 0').toBeGreaterThan(0);
    Logger.info(`Baseline row count captured: ${baseline}`);
    return baseline;
  }

  async verifyRowCountEquals(expected: number, opts?: { timeout?: number }): Promise<void> {
    await expect(this.activePanelRows).toHaveCount(expected, opts);
    Logger.info(`Row count equals ${expected}`);
  }

  async verifyRowCountAtMost(baseline: number, opts?: { timeout?: number }): Promise<void> {
    await expect
      .poll(async () => await this.activePanelRows.count(), { timeout: opts?.timeout ?? 15000 })
      .toBeLessThanOrEqual(baseline);
    Logger.info(`Row count ≤ baseline ${baseline}`);
  }

  //  PUBLIC METHODS — Pagination atomic primitives (getters / actions / verifiers)

  async getCurrentPageSize(): Promise<number> {
    await expect(this.pageSizeDropdownButton.first()).toBeVisible({ timeout: 15000 });
    const text = ((await this.pageSizeDropdownButton.first().textContent()) || '').trim();
    const match = text.match(/(\d+)/);
    if (!match) throw new Error(`Could not parse page size from dropdown button text: "${text}"`);
    return parseInt(match[1], 10);
  }

  async getAvailablePageSizes(): Promise<number[]> {
    await this.pageSizeDropdownButton.first().click();
    await expect(this.pageSizeOptions.first()).toBeVisible({ timeout: 5000 });
    const labels = await this.pageSizeOptions.allTextContents();
    await this.pageSizeDropdownButton.first().click();
    const sizes = labels
      .map((t) => parseInt((t.match(/\d+/) || ['0'])[0], 10))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (sizes.length === 0) throw new Error(`No numeric page-size options parsed from: [${labels.join(', ')}]`);
    return sizes;
  }

  async setPageSize(size: number): Promise<void> {
    const total = await this.getActiveTabBadgeCount();
    await this.pageSizeDropdownButton.first().click();
    await expect(this.pageSizeOptions.first()).toBeVisible({ timeout: 5000 });
    const option = this.pageSizeOptions.filter({ hasText: new RegExp(`^\\s*${size}\\s*$`) }).first();
    await option.click();
    const expectedVisible = Math.min(size, total);
    await expect
      .poll(
        async () => (await this.activePanelRows.count()) === expectedVisible ? 'matched' : 'pending',
        { intervals: [200, 300, 500, 1000, 1500, 2000, 3000, 3000], timeout: 30000 }
      )
      .toBe('matched');
    Logger.info(`Page size set to ${size} (visible ${expectedVisible} = min(${size}, ${total}))`);
  }

  async getDisplayedRange(): Promise<{ from: number; to: number; total: number }> {
    const text = await this.getActivePanelFooterText();
    const match = text.match(/(\d+)\s*to\s*(\d+)\s*of\s*(\d+)/i);
    if (!match) throw new Error(`Could not parse range from footer: "${text}"`);
    return { from: parseInt(match[1], 10), to: parseInt(match[2], 10), total: parseInt(match[3], 10) };
  }

  async isPageSizeDropdownVisible(): Promise<boolean> {
    return await this.pageSizeDropdownButton.first().isVisible().catch(() => false);
  }

  async isPrevButtonDisabled(): Promise<boolean> {
    return await this.isPaginationItemDisabled(this.prevPageItem.first(), this.prevPageLink.first());
  }

  async isNextButtonDisabled(): Promise<boolean> {
    return await this.isPaginationItemDisabled(this.nextPageItem.first(), this.nextPageLink.first());
  }

  async hasMultiplePages(): Promise<boolean> {
    const badge = await this.getActiveTabBadgeCount();
    if (badge === 0) return false;
    const visibleCount = await this.activePanelRows.count();
    return visibleCount < badge;
  }

  async clickNextPage(): Promise<void> {
    const before = await this.getInvoiceRows();
    await this.nextPageLink.first().click();
    await this.waitForPageContentToChange(before);
  }

  async clickPrevPage(): Promise<void> {
    const before = await this.getInvoiceRows();
    await this.prevPageLink.first().click();
    await this.waitForPageContentToChange(before);
  }

  async navigateToLastPage(): Promise<void> {
    const safety = 200;
    for (let i = 0; i < safety; i++) {
      if (await this.isNextButtonDisabled()) {
        Logger.info(`Reached last page after ${i} next-click(s) — via disabled marker`);
        return;
      }
      const { to, total } = await this.getDisplayedRange();
      if (to >= total) {
        Logger.info(`Reached last page after ${i} next-click(s) — via footer (${to}/${total})`);
        return;
      }
      await this.clickNextPage();
    }
    throw new Error(`Could not reach last page after ${safety} 'next' clicks — possible pagination bug`);
  }

  //  PUBLIC METHODS — Table row extraction (typed POM)

  async getInvoiceRows(): Promise<InvoiceRow[]> {
    const headerMap = await this.buildHeaderIndexMap();
    const actionIdx = headerMap.get(this.normalizeHeader('Action'));
    const rowLocators = await this.activePanelRows.all();
    const rows: InvoiceRow[] = [];
    for (const rowLocator of rowLocators) {
      const cellLocators = await rowLocator.locator('td').all();
      const cellTexts: string[] = [];
      for (const cellLocator of cellLocators) {
        const text = ((await cellLocator.textContent()) || '').trim();
        cellTexts.push(text);
      }
      let actionText: string | undefined;
      let actionHref: string | undefined;
      let publicationId: string | undefined;
      let actionInvoiceId: string | undefined;
      if (actionIdx !== undefined) {
        const actionCell = rowLocator.locator('td').nth(actionIdx);
        const primaryLink = actionCell.locator('a[href*="invoicepublicationform"]').first();
        if (await primaryLink.count() > 0) {
          actionText = ((await primaryLink.textContent()) || '').trim() || undefined;
          actionHref = (await primaryLink.getAttribute('href')) || undefined;
          if (actionHref) {
            const match = actionHref.match(/[?&]invoiceId=(\d+)/i);
            if (match) actionInvoiceId = match[1];
          }
        }
        const tagInput = actionCell.locator('input[data-publicationid]').first();
        if (await tagInput.count() > 0) {
          publicationId = (await tagInput.getAttribute('data-publicationid')) || undefined;
        }
      }
      rows.push({
        status: this.lookupCellText(cellTexts, headerMap, 'Status'),
        journalTitle: this.lookupCellText(cellTexts, headerMap, 'Journal title'),
        articleTitle: this.lookupCellText(cellTexts, headerMap, 'Article Title'),
        author: this.lookupCellText(cellTexts, headerMap, 'Author'),
        invoiceId: this.lookupCellText(cellTexts, headerMap, 'Invoice ID'),
        manuscriptId: this.lookupCellText(cellTexts, headerMap, 'Manuscript ID'),
        log: this.lookupCellText(cellTexts, headerMap, 'Log'),
        team: this.lookupCellText(cellTexts, headerMap, 'Team'),
        files: this.lookupCellText(cellTexts, headerMap, 'Files'),
        actionText,
        actionHref,
        publicationId,
        actionInvoiceId,
      });
    }
    return rows;
  }

  async getVisibleRowCount(): Promise<number> {
    return await this.activePanelRows.count();
  }

  async getBadgeCount(key: InvoiceStatusKey): Promise<number> {
    return await this.getTabCount(key);
  }

  async getActiveTabBadgeCount(): Promise<number> {
    const label = await this.getActiveTabName();
    const entry = (Object.entries(invoiceStatus) as [InvoiceStatusKey, string][])
      .find(([, l]) => l === label);
    if (!entry) {
      throw new Error(`Could not resolve active tab label "${label}" to a known InvoiceStatusKey`);
    }
    return await this.getTabCount(entry[0]);
  }

  async switchToTab(key: InvoiceStatusKey): Promise<void> {
    await this.clickTab(key);
    await this.verifyActiveTab(key);
    const badge = await this.getBadgeCount(key);
    if (badge === 0) {
      await expect(this.emptyStateRow).toBeVisible({ timeout: 30000 });
      return;
    }
    await expect(this.activePanelRows.first()).toBeVisible({ timeout: 45000 });
    await this.waitForRowsToStabilize();
  }

  private async waitForRowsToStabilize(): Promise<void> {
    let lastCount: number | null = null;
    let consecutiveMatches = 0;
    await expect
      .poll(
        async () => {
          const count = await this.activePanelRows.count();
          if (count === 0) {
            consecutiveMatches = 0;
            lastCount = count;
            return 'pending';
          }
          if (count === lastCount) {
            consecutiveMatches++;
            // 3 reads agreeing (~1–2s of no change) is the "safely stable" threshold.
            if (consecutiveMatches >= 2) return 'stable';
            return 'verifying';
          }
          consecutiveMatches = 0;
          lastCount = count;
          return 'changing';
        },
        { intervals: [300, 500, 700, 1000, 1500, 2000, 2500, 3000], timeout: 30000 }
      )
      .toBe('stable');
  }

  //  PUBLIC VERIFIERS — atomic assertions (one assertion per method)

  async verifyVisibleCountMatchesPageSize(visibleCount: number, pageSize: number, total: number): Promise<void> {
    const expected = Math.min(pageSize, total);
    expect(
      visibleCount,
      `Visible rows (${visibleCount}) should equal min(pageSize=${pageSize}, total=${total})=${expected}`
    ).toBe(expected);
    Logger.info(`Visible rows ${visibleCount} = min(pageSize ${pageSize}, total ${total}) = ${expected} ✓`);
  }

  async verifyFooterRangeMatchesPageSize(range: { from: number; to: number; total: number }, pageSize: number): Promise<void> {
    const span = range.to - range.from + 1;
    expect(
      span,
      `Footer range '${range.from} to ${range.to}' spans ${span} row(s); expected ≤ pageSize (${pageSize})`
    ).toBeLessThanOrEqual(pageSize);
    Logger.info(`Footer span ${range.from}-${range.to} (${span}) ≤ pageSize ${pageSize} ✓`);
  }

  async verifyPageSizeDropdownVisibilityForBadge(key: InvoiceStatusKey, badge: number): Promise<void> {
    if (badge === 0) {
      Logger.info(`'${invoiceStatus[key]}' tab has 0 rows — skipping dropdown visibility check`);
      return;
    }
    const dropdown = this.pageSizeDropdownButton.first();
    if (badge > 50) {
      await expect(
        dropdown,
        `'${invoiceStatus[key]}' tab badge=${badge} (> 50) — page-size dropdown should be visible`
      ).toBeVisible({ timeout: 30000 });
    } else {
      await expect(
        dropdown,
        `'${invoiceStatus[key]}' tab badge=${badge} (≤ 50) — page-size dropdown should be hidden`
      ).toBeHidden({ timeout: 10000 });
    }
    Logger.info(`'${invoiceStatus[key]}' tab badge=${badge}, dropdown visibility matches the >50 rule ✓`);
  }

  async verifyFooterStartsAt(expectedFrom: number): Promise<void> {
    const range = await this.getDisplayedRange();
    expect(
      range.from,
      `Footer 'from' should be ${expectedFrom}, got ${range.from} (full range: ${range.from}-${range.to} of ${range.total})`
    ).toBe(expectedFrom);
    Logger.info(`Footer starts at ${expectedFrom} ✓`);
  }

  async verifyFooterRangeEquals(expected: { from: number; to: number; total: number }): Promise<void> {
    const actual = await this.getDisplayedRange();
    expect(actual, `Footer should restore to ${expected.from}-${expected.to} of ${expected.total}`).toEqual(expected);
    Logger.info(`Footer restored to ${expected.from}-${expected.to} of ${expected.total} ✓`);
  }

  async verifyFirstRowDiffersFrom(previousLastRow: InvoiceRow): Promise<void> {
    const rows = await this.getInvoiceRows();
    expect(rows.length, 'Need at least 1 row to verify continuity').toBeGreaterThan(0);
    expect(
      rows[0],
      'First row of new page must not equal last row of previous page — would mean a row appears on two pages'
    ).not.toEqual(previousLastRow);
    Logger.info(`Page boundary clean: first row of current page differs from last row of previous page ✓`);
  }

  async verifyPrevButtonDisabled(): Promise<void> {
    const before = await this.getDisplayedRange();
    expect(before.from, 'Test assumes the table is on the first page').toBe(1);
    await this.prevPageLink.first().click();
    await this.waitForFooterToSettle();
    const after = await this.getDisplayedRange();
    expect(
      after,
      `Clicking 'previous' on the first page changed the displayed range from ` +
      `${before.from}-${before.to} of ${before.total} to ${after.from}-${after.to} of ${after.total} ` +
      `— pagination is incorrectly navigating past the boundary (Dev currently wraps to the last page; ` +
      `Staging correctly disables the prev button)`
    ).toEqual(before);
    Logger.info(`'Previous page' confirmed inert on first page (range stayed at ${before.from}-${before.to}) ✓`);
  }

  async verifyNextButtonDisabled(): Promise<void> {
    const before = await this.getDisplayedRange();
    expect(before.to, 'Test assumes the table is on the last page').toBe(before.total);
    await this.nextPageLink.first().click();
    await this.waitForFooterToSettle();
    const after = await this.getDisplayedRange();
    expect(
      after,
      `Clicking 'next' on the last page changed the displayed range from ` +
      `${before.from}-${before.to} of ${before.total} to ${after.from}-${after.to} of ${after.total} ` +
      `— pagination is incorrectly navigating past the boundary (Dev currently wraps to the first page; ` +
      `Staging correctly disables the next button)`
    ).toEqual(before);
    Logger.info(`'Next page' confirmed inert on last page (range stayed at ${before.from}-${before.to}) ✓`);
  }

  async verifyFooterTotalEquals(expectedTotal: number): Promise<void> {
    const { total } = await this.getDisplayedRange();
    expect(
      total,
      `Pagination footer total should be ${expectedTotal}, got ${total} — bootstrap-table is known not to refresh the total after search; this assertion guards that quirk`
    ).toBe(expectedTotal);
    Logger.info(`Footer total stayed at ${expectedTotal} ✓`);
  }

  async verifyAllRowsHaveActionText(expectedAction: InvoiceActionLabel): Promise<void> {
    const rows = await this.getInvoiceRows();
    expect(rows.length, 'Active tab has no rows to inspect').toBeGreaterThan(0);
    for (const [i, row] of rows.entries()) {
      expect(
        row.actionText,
        `Row ${i + 1} action text mismatch (manuscriptId=${row.manuscriptId}, publicationId=${row.publicationId})`
      ).toBe(expectedAction);
    }
    Logger.info(`All ${rows.length} row(s) show action '${expectedAction}' ✓`);
  }

  async verifyAllRowsHaveNoAction(): Promise<void> {
    const rows = await this.getInvoiceRows();
    expect(rows.length, 'Active tab has no rows to inspect').toBeGreaterThan(0);
    for (const [i, row] of rows.entries()) {
      expect(
        row.actionText,
        `Row ${i + 1} expected no action; got '${row.actionText}' (manuscriptId=${row.manuscriptId})`
      ).toBeFalsy();
    }
    Logger.info(`All ${rows.length} row(s) have no action button ✓`);
  }

  async clickRandomActionInRow(
    actionText: InvoiceActionLabel,
    opts?: { candidateIndex?: number }
  ): Promise<InvoiceRow> {
    const rows = await this.getInvoiceRows();
    const candidates = rows.filter((r) => r.actionText === actionText && r.publicationId);
    expect(
      candidates.length,
      `No row in the active tab has action '${actionText}' (saw: ${[...new Set(rows.map((r) => r.actionText ?? '(none)'))].join(', ')})`
    ).toBeGreaterThan(0);
    const pickIndex = opts?.candidateIndex !== undefined
      ? opts.candidateIndex % candidates.length
      : TestHelper.generateRandomNumber(0, candidates.length - 1);
    const picked = candidates[pickIndex];
    Logger.info(`Picked row with action '
      ${actionText}': publicationId=${picked.publicationId}, 
      manuscriptId=${picked.manuscriptId}, invoiceId=${picked.invoiceId ?? '(none)'}`);
    const rowLocator = this.activePanelRows.filter({
      has: this.page.locator(this.publicationInputSelector(picked.publicationId!)),
    }).first();
    await rowLocator.locator('a[href*="invoicepublicationform"]').first().click();
    return picked;
  }

  async verifyNavigatedToInvoiceForm(
    publicationId: string,
    opts: { invoiceIdMode: 'with-id' | 'without-id'; invoiceId?: string }
  ): Promise<void> {
    const guidEscaped = publicationId.replace(/[-]/g, '\\-');
    const pattern = opts.invoiceIdMode === 'with-id'
      ? new RegExp(`/publication/${guidEscaped}/invoicepublicationform/\\?invoiceId=${opts.invoiceId ?? '\\d+'}`, 'i')
      : new RegExp(`/publication/${guidEscaped}/invoicepublicationform/?$`, 'i');
    await expect(this.page).toHaveURL(pattern, { timeout: 15000 });
    Logger.info(`Navigated to invoice form for publication ${publicationId} (mode=${opts.invoiceIdMode}) ✓`);
  }

  async pickDistinctTaggableRow(index: number, opts?: { requireInvoiceId?: boolean }): Promise<InvoiceRow> {
    const requireInvoiceId = opts?.requireInvoiceId ?? true;
    await expect(this.activePanelRows.first()).toBeVisible({ timeout: 15000 });
    const rows = await this.getInvoiceRows();
    const seen = new Set<string>();
    const distinct: InvoiceRow[] = [];
    for (const r of rows) {
      if (!r.publicationId) continue;
      if (requireInvoiceId && !r.invoiceId) continue;
      if (seen.has(r.publicationId)) continue;
      seen.add(r.publicationId);
      distinct.push(r);
    }
    expect(
      distinct.length,
      `Need at least ${index + 1} distinct invoiced publication(s) in the active tab; found ${distinct.length}`
    ).toBeGreaterThan(index);
    const row = distinct[index];
    Logger.info(`Picked distinct taggable row #${index}: publicationId=${row.publicationId}, invoiceId=${row.invoiceId}, status="${row.status}"`);
    return row;
  }

  /** Maps a displayed status label (from a row's Status column) to its tab key. */
  tabKeyForStatus(statusLabel: string): InvoiceStatusKey {
    const normalized = (statusLabel ?? '').trim().toLowerCase();
    const entry = (Object.entries(invoiceStatus) as [InvoiceStatusKey, string][])
      .find(([key, label]) => key !== 'All' && label.toLowerCase() === normalized);
    if (!entry) {
      throw new Error(
        `Could not map row status "${statusLabel}" to a tab. Known statuses: ${Object.values(invoiceStatus).join(', ')}`
      );
    }
    return entry[0];
  }

  async addTag(publicationId: string, tag: string): Promise<void> {
    const input = this.tagInputFor(publicationId);
    await input.scrollIntoViewIfNeeded();
    await input.click();
    await input.fill(tag);
    const saved = this.waitForTagSave('AddPublicationTag', publicationId, tag);
    await input.press('Enter');
    const resp = await saved;
    expect(resp.ok(), `AddPublicationTag POST returned ${resp.status()}`).toBeTruthy();
    await expect(
      this.tagChip(publicationId, tag).first(),
      `Tag chip "${tag}" should render after Enter`
    ).toBeVisible({ timeout: 10000 });
    Logger.info(`Added tag "${tag}" to publication ${publicationId} (save committed)`);
  }

  async removeTag(publicationId: string, tag: string): Promise<void> {
    const chip = this.tagChip(publicationId, tag).first();
    const saved = this.waitForTagSave('DeletePublicationTag', publicationId, tag);
    await chip.locator(this.tagRemoveSelector).click();
    const resp = await saved;
    expect(resp.ok(), `DeletePublicationTag POST returned ${resp.status()}`).toBeTruthy();
    await expect(
      this.tagChip(publicationId, tag),
      `Tag chip "${tag}" should disappear after clicking its remove control`
    ).toHaveCount(0, { timeout: 10000 });
    Logger.info(`Removed tag "${tag}" from publication ${publicationId} (save committed)`);
  }

  async removeTagIfPresent(publicationId: string, tag: string): Promise<void> {
    const chip = this.tagChip(publicationId, tag).first();
    if ((await chip.count()) === 0) return;
    const saved = this.waitForTagSave('DeletePublicationTag', publicationId, tag).catch(() => null);
    await chip.locator(this.tagRemoveSelector).click().catch(() => {});
    await saved;
    await expect(this.tagChip(publicationId, tag)).toHaveCount(0, { timeout: 10000 }).catch(() => {});
    Logger.info(`Cleanup: removed lingering tag "${tag}" from publication ${publicationId}`);
  }

  async reloadAndRevalidate(): Promise<void> {
    await this.reload();
    await this.validatePage();
    await this.dismissPrivacyPopup();
  }

  async verifyTagVisible(publicationId: string, tag: string): Promise<void> {
    await expect(
      this.tagChip(publicationId, tag).first(),
      `Tag "${tag}" should be rendered on publication ${publicationId}`
    ).toBeVisible({ timeout: 15000 });
    Logger.info(`Tag "${tag}" present on publication ${publicationId} ✓`);
  }

  async verifyTagAbsent(publicationId: string, tag: string): Promise<void> {
    await expect(
      this.tagChip(publicationId, tag),
      `Tag "${tag}" should NOT be rendered on publication ${publicationId}`
    ).toHaveCount(0, { timeout: 15000 });
    Logger.info(`Tag "${tag}" absent on publication ${publicationId} ✓`);
  }

  //  PRIVATE HELPERS — atomic actions / assertions

  // ── Tag locator builders (scoped to the active panel) ────────────────
  private tagRow(publicationId: string): Locator {
    return this.activePanelRows
      .filter({ has: this.page.locator(this.publicationInputSelector(publicationId)) })
      .first();
  }

  private tagWidget(publicationId: string): Locator {
    return this.tagRow(publicationId).locator(this.tagWidgetSelector);
  }

  private tagInputFor(publicationId: string): Locator {
    return this.tagWidget(publicationId).locator(this.tagTypeInputSelector);
  }

  private tagChip(publicationId: string, tag: string): Locator {
    return this.tagWidget(publicationId).locator(this.tagChipSelector, { hasText: tag });
  }

  private waitForTagSave(fn: 'AddPublicationTag' | 'DeletePublicationTag', publicationId: string, tag: string) {
    return this.page.waitForResponse((resp) => {
      const req = resp.request();
      if (req.method() !== 'POST' || !resp.url().includes(this.tagSaveEndpoint)) return false;
      const body = req.postData() ?? '';
      return body.includes(`_Function=${fn}`) && body.includes(publicationId) && body.includes(`tag=${tag}`);
    }, { timeout: 30000 });
  }

  private getTabLocator(key: InvoiceStatusKey): Locator {
    const map: Record<InvoiceStatusKey, Locator> = {
      All: this.allTab,
      AcceptedPending: this.acceptedPendingInvoiceTab,
      InvoiceReceived: this.invoiceReceivedTab,
      PaymentPending: this.paymentPendingTab,
      PaymentCompleted: this.paymentCompletedTab,
      Cancelled: this.cancelledTab,
    };
    return map[key];
  }

  private async clickTab(key: InvoiceStatusKey): Promise<void> {
    await this.getTabLocator(key).click();
    await expect(this.getTabLocator(key)).toHaveClass(/active/);
    Logger.info(`Switched to '${invoiceStatus[key]}' tab`);
  }

  private async getActiveTabName(): Promise<string> {
    return (await this.activeTab.getAttribute('data-name')) || '';
  }

  private async verifyActiveTab(key: InvoiceStatusKey): Promise<void> {
    const expected = invoiceStatus[key];
    const actual = await this.getActiveTabName();
    expect(actual, `Expected active tab '${expected}', got '${actual}'`).toBe(expected);
    Logger.info(`Active tab confirmed: '${expected}'`);
  }

  private async getTabCount(key: InvoiceStatusKey): Promise<number> {
    const index = invoiceTabOrder.indexOf(key);
    if (index < 0) throw new Error(`Unknown tab key: ${key}`);
    const text = await this.tabCount.nth(index).textContent();
    return parseInt(text?.trim() || '0', 10);
  }

  private async getActivePanelFooterText(): Promise<string> {
    await this.activePanelFooter.waitFor({ state: 'visible', timeout: 60000 });
    return ((await this.activePanelFooter.textContent()) || '').trim();
  }

  // ── Pagination helpers ────────────────────────────────────────────────

  private async isPaginationItemDisabled(item: Locator, link: Locator): Promise<boolean> {
    const liClass = (await item.getAttribute('class')) || '';
    if (/\bdisabled\b/.test(liClass)) return true;
    const ariaDisabled = (await link.getAttribute('aria-disabled')) || '';
    if (ariaDisabled.toLowerCase() === 'true') return true;
    const disabledAttr = await link.getAttribute('disabled');
    return disabledAttr !== null;
  }

  private async waitForPageContentToChange(baseline: InvoiceRow[]): Promise<void> {
    const baselineSnapshot = JSON.stringify(baseline);
    await expect
      .poll(
        async () => {
          const current = await this.getInvoiceRows();
          if (current.length === 0) return 'pending';
          return JSON.stringify(current) !== baselineSnapshot ? 'changed' : 'unchanged';
        },
        { intervals: [150, 250, 500, 1000, 1500, 2000], timeout: 15000 }
      )
      .toBe('changed');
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

  private async getFooterTotalCount(): Promise<number> {
    const text = await this.getActivePanelFooterText();
    const match = text.match(/of\s+(\d+)/i);
    return match ? parseInt(match[1], 10) : 0;
  }

  private async verifyAllTabCountIsSum(): Promise<void> {
    const allCount = await this.getTabCount('All');
    const statusCounts = await Promise.all(
      invoiceTabOrder.filter((k) => k !== 'All').map((k) => this.getTabCount(k))
    );
    const sumOfOthers = statusCounts.reduce((a, b) => a + b, 0);

    expect(allCount, `'All' badge ${allCount} should be ≥ sum of 5 status tab counts ${sumOfOthers}`)
      .toBeGreaterThanOrEqual(sumOfOthers);
    if (allCount !== sumOfOthers) {
      Logger.warn(`'All' tab count = ${allCount}, sum of 5 status tab counts = ${sumOfOthers} — ${allCount - sumOfOthers} invoice(s) in an untracked status`);
    } else {
      Logger.info(`'All' tab count = ${allCount} = sum of 5 status tab counts`);
    }
  }

  private async verifyNoI18nPlaceholderInHeaders(): Promise<void> {
    const headers = (await this.activePanelHeaders.allTextContents()).map((s) => s.trim()).filter(Boolean);
    expect(headers.length, 'Expected at least one column header').toBeGreaterThan(0);
    for (const h of headers) {
      expect(h, `Header "${h}" looks like an unresolved i18n key`)
        .not.toMatch(/^\[\[|TranslationNotFound/);
    }
    Logger.info(`All ${headers.length} column header(s) are human-readable`);
  }

  // ── Header & search helpers ────────────────────────────────────────
  
  private normalizeHeader(s: string): string {
    return s.toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  private async buildHeaderIndexMap(): Promise<Map<string, number>> {
    const headers = (await this.activePanelHeaders.allTextContents()).map((s) => s.trim());
    const map = new Map<string, number>();
    for (const [i, header] of headers.entries()) {
      const key = this.normalizeHeader(header);
      if (key && !map.has(key)) map.set(key, i);
    }
    return map;
  }

  private lookupCellText(cells: string[], headerMap: Map<string, number>, headerText: string): string | undefined {
    const needle = this.normalizeHeader(headerText);
    const exact = headerMap.get(needle);
    if (exact !== undefined) return cells[exact];
    for (const [key, idx] of headerMap.entries()) {
      if (key.includes(needle) || needle.includes(key)) {
        return cells[idx];
      }
    }
    return undefined;
  }

  private headerToField(headerText: string): keyof InvoiceRow | undefined {
    const map: Record<string, keyof InvoiceRow> = {
      status: 'status',
      journaltitle: 'journalTitle',
      title: 'articleTitle',
      articletitle: 'articleTitle',
      author: 'author',
      invoiceid: 'invoiceId',
      manuscriptid: 'manuscriptId',
      log: 'log',
      team: 'team',
      files: 'files',
    };
    return map[this.normalizeHeader(headerText)];
  }

  private async pickRandomCellWithValue(headerText: string): Promise<string> {
    const field = this.headerToField(headerText);
    if (!field) {
      throw new Error(`No InvoiceRow field is mapped for header "${headerText}" — update headerToField()`);
    }
    const searchValue = await this.activePanelSearchInput.inputValue().catch(() => '');
    if (searchValue) {
      Logger.warn(`Stale search "${searchValue}" detected in input — clearing before pick`);
      await this.clearSearch();
    }
    await expect(this.activePanelRows.first()).toBeVisible({ timeout: 10000 });
    const rows = await this.getInvoiceRows();
    if (rows.length === 0) {
      throw new Error(`Active tab has 0 rows — cannot pick a "${headerText}" value to search by. Switch to a tab with data first.`);
    }

    const candidates: { rowIndex: number; value: string }[] = [];
    for (const [rowIndex, row] of rows.entries()) {
      const value = row[field] ?? '';
      if (value) candidates.push({ rowIndex, value });
    }

    if (candidates.length === 0) {
      throw new Error(`Column "${headerText}" (${field}) has only empty values across all ${rows.length} visible row(s)`);
    }

    const pick = candidates[TestHelper.generateRandomNumber(0, candidates.length - 1)];
    Logger.info(`Picked row ${pick.rowIndex + 1}/${rows.length} (${candidates.length} non-empty in ${field}): "${pick.value}"`);
    return pick.value;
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
          const emptyVisible = await this.emptyStateRow.isVisible().catch(() => false);
          if (emptyVisible) return 'no-match';
          const count = await this.activePanelRows.count();
          if (count === 0) return 'pending';
          if (count !== preFilterCount) return 'count-changed';
          const firstRowText = (await this.activePanelRows.first().textContent()) || '';
          return firstRowText.toLowerCase().includes(needle) ? 'matched' : 'pending';
        },
        { intervals: [200, 300, 500, 500, 1000, 1000, 1500, 2000, 2000], timeout: 25000 }
      )
      .not.toBe('pending');
  }

  // ── Privacy popup ───────────────────────────────────────────────────

  private async verifyValueYourPrivacyPopup(): Promise<void> {
    const isPopupVisible = await this.isVisible(this.popupDialog);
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
