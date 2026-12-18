import { test } from '@fixtures/base.fixture';
import { Logger } from '@utils/logger';
import { licenseTabs, licenseTabOrder, searchableLicenseColumns } from 'src/data/testData';

test.describe('Licence Management Tests', () => {

  test.beforeEach(async ({ licenseManagementPage }) => {
    Logger.info('Starting test setup');
    await licenseManagementPage.navigateWithAuth();
    await licenseManagementPage.validatePage();
    await licenseManagementPage.dismissPrivacyPopup();
    Logger.info('Licence Management Page loaded successfully');
  });

  test.describe('Task List & Tabs', () => {

    test(`Default active tab is 'My Task List' on load`, { tag: '@LM-001' }, async ({ licenseManagementPage }) => {
      Logger.info(`Test: default 'My Task List' tab on load`);

      const activeTab = await licenseManagementPage.getActiveTabName();
      await licenseManagementPage.verifyActiveTab(activeTab, licenseTabs.MyTaskList.label);

      Logger.info('Test completed successfully');
    });

    test(`Tab badge counts match displayed row totals`, { tag: '@LM-002' }, async ({ licenseManagementPage }) => {
      Logger.info('Test: tab badge counts match footer totals');

      for (const key of licenseTabOrder) {
        await licenseManagementPage.switchToTab(key);
        const badge = await licenseManagementPage.getTabBadgeCount(key);
        const footerTotal = await licenseManagementPage.getActivePanelFooterTotal();
        await licenseManagementPage.verifyBadgeMatchesFooterTotal(licenseTabs[key].label, badge, footerTotal);
      }

      Logger.info('Test completed successfully');
    });

    test(`My Task List articles all appear in All Articles`, { tag: '@LM-003' }, async ({ licenseManagementPage }) => {
      test.slow();
      Logger.info('Test: My Task List articles are a subset of All Articles');

      await licenseManagementPage.switchToTab('MyTaskList');
      const taskListIds = await licenseManagementPage.collectArticleIdsAcrossPages();

      await licenseManagementPage.switchToTab('AllArticles');
      const allArticleIds = await licenseManagementPage.collectArticleIdsAcrossPages();

      await licenseManagementPage.verifyIsSubsetOf(
        taskListIds,
        allArticleIds,
        licenseTabs.MyTaskList.label,
        licenseTabs.AllArticles.label
      );

      Logger.info('Test completed successfully');
    });
  });

  test.describe('Search Licences', () => {
    test.beforeEach(async ({ licenseManagementPage }) => {
      await licenseManagementPage.switchToTab('AllArticles');
    });

    for (const [index, column] of searchableLicenseColumns.entries()) {
      const testId = `LM-${String(4 + index).padStart(3, '0')}`;
      test(`Search by ${column} returns matching rows`, { tag: `@${testId}` }, async ({ licenseManagementPage }) => {
        Logger.info(`Test: search by ${column}`);

        const query = await licenseManagementPage.applyColumnSearch(column);
        await licenseManagementPage.verifyAtLeastOneResult(query);
        await licenseManagementPage.verifyARowMatchesColumn(query, column);

        Logger.info('Test completed successfully');
      });
    }

    test(`Search with no matches displays empty state`, { tag: '@LM-008' }, async ({ licenseManagementPage }) => {
      Logger.info('Test: search with no matches displays empty state');

      await licenseManagementPage.typeSearch('Zzz No Match Automation 123');
      await licenseManagementPage.verifyEmptyState();
      await licenseManagementPage.verifyRowCountEquals(0);

      Logger.info('Test completed successfully');
    });

    test(`Clearing the search restores the full list`, { tag: '@LM-009' }, async ({ licenseManagementPage }) => {
      Logger.info('Test: clearing the search restores the full list');

      const baseline = await licenseManagementPage.captureBaselineRowCount();
      await licenseManagementPage.applyColumnSearch('Title');
      await licenseManagementPage.verifyRowCountAtMost(baseline);
      await licenseManagementPage.clearSearch();
      await licenseManagementPage.verifyRowCountEquals(baseline, { timeout: 15000 });

      Logger.info('Test completed successfully');
    });
  });

  test.describe('Licence Change Requested Filter', () => {
    test.beforeEach(async ({ licenseManagementPage }) => {
      await licenseManagementPage.switchToTab('AllArticles');
    });

    test(`Enabling the filter shows only tagged rows`, { tag: '@LM-010' }, async ({ licenseManagementPage }) => {
      test.fail(true, 'Known product issue: the "Licence change requested" filter checkbox toggles but the table is not filtered — untagged rows still show. Remove this annotation once the filter is wired up.');
      Logger.info('Test: enabling the filter shows only tagged rows');

      await licenseManagementPage.setTagFilter(true);
      await licenseManagementPage.verifyOnlyChangeRequestedRowsShown();

      Logger.info('Test completed successfully');
    });

    test(`Disabling the filter restores the full list`, { tag: '@LM-011' }, async ({ licenseManagementPage }) => {
      Logger.info('Test: disabling the filter restores the full list');

      const baseline = await licenseManagementPage.captureBaselineRowCount();
      await licenseManagementPage.setTagFilter(true);
      await licenseManagementPage.setTagFilter(false);
      await licenseManagementPage.verifyRowCountEquals(baseline, { timeout: 15000 });

      Logger.info('Test completed successfully');
    });
  });

  test.describe('Pagination', () => {

    // Pagination is exercised on the larger 'All Articles' tab (the records-per-page
    // dropdown only appears once the row count exceeds the smallest page size).
    test.beforeEach(async ({ licenseManagementPage }) => {
      await licenseManagementPage.switchToTab('AllArticles');
    });

    test(`Records per page reflects the displayed row count`, { tag: '@LM-012' }, async ({ licenseManagementPage }) => {
      Logger.info('Test: records per page reflects the displayed row count');

      const pageSize = await licenseManagementPage.getCurrentPageSize();
      const range = await licenseManagementPage.getDisplayedRange();
      const visibleCount = await licenseManagementPage.getVisibleRowCount();

      await licenseManagementPage.verifyVisibleCountMatchesPageSize(visibleCount, pageSize, range.total);
      await licenseManagementPage.verifyFooterRangeMatchesPageSize(range, pageSize);

      Logger.info('Test completed successfully');
    });

    test(`Records-per-page dropdown visibility follows the row-count rule`, { tag: '@LM-013' }, async ({ licenseManagementPage }) => {
      Logger.info('Test: page-size dropdown visibility follows the row-count rule');

      // 'All Articles' (many rows) — dropdown shown; derive the threshold from its options.
      const options = await licenseManagementPage.getAvailablePageSizes();
      const threshold = options[0];
      const manyCount = (await licenseManagementPage.getDisplayedRange()).total;
      const manyVisible = await licenseManagementPage.isPageSizeDropdownVisible();
      await licenseManagementPage.verifyPageSizeDropdownVisibility(manyCount, threshold, manyVisible);

      // 'My Task List' (few rows) — dropdown hidden.
      await licenseManagementPage.switchToTab('MyTaskList');
      const fewCount = (await licenseManagementPage.getDisplayedRange()).total;
      const fewVisible = await licenseManagementPage.isPageSizeDropdownVisible();
      await licenseManagementPage.verifyPageSizeDropdownVisibility(fewCount, threshold, fewVisible);

      Logger.info('Test completed successfully');
    });

    test(`Page-size option changes the displayed row count`, { tag: '@LM-014' }, async ({ licenseManagementPage }) => {
      Logger.info('Test: page-size option changes the displayed row count');

      const total = (await licenseManagementPage.getDisplayedRange()).total;
      await licenseManagementPage.setPageSize(25);
      const visibleCount = await licenseManagementPage.getVisibleRowCount();

      await licenseManagementPage.verifyVisibleCountMatchesPageSize(visibleCount, 25, total);

      Logger.info('Test completed successfully');
    });

    test(`Next/previous navigation preserves row continuity`, { tag: '@LM-015' }, async ({ licenseManagementPage }) => {
      test.slow(); // pages back and forth
      Logger.info('Test: next/previous navigation preserves row continuity');

      await licenseManagementPage.setPageSize(25); // 46 rows → 2 pages
      const page1Range = await licenseManagementPage.getDisplayedRange();
      const page1Ids = await licenseManagementPage.getArticleIdsOnActiveTab();

      await licenseManagementPage.clickNextPage();
      await licenseManagementPage.verifyFooterStartsAt(page1Range.to + 1);
      await licenseManagementPage.verifyFirstRowDiffersFrom(page1Ids[page1Ids.length - 1]);

      await licenseManagementPage.clickPrevPage();
      await licenseManagementPage.verifyFooterRangeEquals(page1Range);
      await licenseManagementPage.verifyRowOrderUnchanged(page1Ids);

      Logger.info('Test completed successfully');
    });

    test(`Previous button disabled on first page`, { tag: '@LM-016' }, async ({ licenseManagementPage }) => {
      test.fail(true, 'Known product issue: on the first page the Previous control is not disabled — it wraps to the last page (bootstrap-table boundary bug, same as IM-022). Remove this annotation once the boundary is fixed.');
      Logger.info('Test: previous button inert on first page');

      await licenseManagementPage.setPageSize(25); // force multiple pages
      await licenseManagementPage.verifyPrevButtonInertOnFirstPage();

      Logger.info('Test completed successfully');
    });

    test(`Next button disabled on last page`, { tag: '@LM-017' }, async ({ licenseManagementPage }) => {
      test.fail(true, 'Known product issue: on the last page the Next control is not disabled — it wraps to the first page (bootstrap-table boundary bug, same as IM-023). Remove this annotation once the boundary is fixed.');
      Logger.info('Test: next button inert on last page');

      await licenseManagementPage.setPageSize(25); // force multiple pages
      await licenseManagementPage.navigateToLastPage();
      await licenseManagementPage.verifyNextButtonInertOnLastPage();

      Logger.info('Test completed successfully');
    });
  });
});
