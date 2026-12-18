import { test } from '../src/fixtures/base.fixture';
import { menuItems } from '../src/data/menuItems';

test.describe('Dashboard Tests', () => {
  test.beforeEach(async ({ dashboardPage }) => {
    await dashboardPage.navigateWithAuth();
    await dashboardPage.verifyHomePageLoaded();
  });

  for (const menuItem of menuItems) {
    test(`Validate ${menuItem.name} Page URL`, async ({ dashboardPage, pageFactory }) => {
      await dashboardPage.clickMenuItem(menuItem.name);
      const page = pageFactory.getPage(menuItem.pageFixture);
      await page.validatePage();
    });
  }
});