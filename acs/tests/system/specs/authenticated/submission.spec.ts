import { expect } from '@playwright/test';
import { generateManuscriptTitle } from '../../utils/helper';
import testData from '../../fixtures/data/submission.json';
import manuscriptTestData from '../../fixtures/data/manuscript-table.json';
import { test } from '../../fixtures/types/interfaces';
import { logger } from '../../utils/logger.instance';
import { ManuscriptTypeEnum } from '../../fixtures/types/enums';
import { JOURNAL_PATHS } from '@/system/fixtures/journal-config/journal-configs';
import { API_GOOGLE_COLLECT } from '@/system/fixtures/journal-config/api-endpoints';

test.describe.serial('Submissions Workflow', () => {
  let manuscriptTitle: string;

  test.beforeEach(async ({ pageManager }) => {
    const { workflow } = testData.submissions;
    manuscriptTitle = generateManuscriptTitle(workflow.titlePrefix);
    await pageManager.home.navigateTo(JOURNAL_PATHS.ACS_ES);
  });

  test.skip('should be able to save a draft with manuscript title only', async ({
    pageManager,
  }) => {
    const article = pageManager.manuscriptManager.article;

    await pageManager.home.waitForApiResponse(API_GOOGLE_COLLECT);
    await article.manuscriptType.clickManuscriptTypeDropdown();
    await article.manuscriptType.selectManuscriptType(
      ManuscriptTypeEnum.ARTICLE,
    );
    await article.manuscriptInfo.fillManuscriptTitle(manuscriptTitle);
    await article.clickSaveSubmissionButton();

    await expect(pageManager.modal.returnHomeBtn).toBeVisible();
    await expect(pageManager.modal.returnHomeBtn).toBeEnabled();

    await pageManager.modal.clickReturnHomeBtn();

    await expect(
      pageManager.authorDashboard.getManuscriptCardByTitle(manuscriptTitle),
    ).toBeVisible();
    await expect(
      pageManager.authorDashboard.getManuscriptCardByTitle(manuscriptTitle),
    ).toContainText(manuscriptTitle);
  });

  test.skip('should be able to add me as an author from Author Information step', async ({
    pageManager,
  }) => {
    const article = pageManager.manuscriptManager.article;
    await article.waitForApiResponse(API_GOOGLE_COLLECT);
    await article.manuscriptType.selectManuscriptType(
      ManuscriptTypeEnum.ARTICLE,
    );
    await article.manuscriptInfo.fillManuscriptTitle(manuscriptTitle);

    await article.authorInfo.clickAuthorInfoDeleteBtn();
    await article.authorInfo.clickAddMeAsAuthorBtn();

    await expect(
      article.authorInfo.getAuthorForm({
        authorName: testData.authorDetails[1].name,
      }),
    ).not.toBeVisible();

    await article.authorInfo.clickAuthorRole({
      authorName: testData.authorDetails[0].name,
      role: testData.authorDetails[0].role,
    });
    await article.authorInfo.clickActionButton();
    await expect(
      article.authorInfo.getAuthorForm({
        authorName: testData.authorDetails[0].name,
      }),
    ).toBeVisible();
    await article.clickSaveSubmissionButton();

    await article.returnHome();
    await pageManager.authorDashboard.searchManuscript(manuscriptTitle);

    await expect(
      pageManager.authorDashboard.getManuscriptCardByTitle(manuscriptTitle),
    ).toBeVisible();
    await expect(
      pageManager.authorDashboard.getManuscriptCardByTitle(manuscriptTitle),
    ).toContainText(manuscriptTitle);

    await expect(
      pageManager.authorDashboard.getCorrespondingAuthorInCard(
        manuscriptTitle,
        testData.authorDetails[0].name,
        manuscriptTestData.columns.awaiting,
      ),
    ).toBeVisible();
    logger.info('Author successfully added and verified in manuscript card');
  });
});
