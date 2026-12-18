import { test as setup } from '../fixtures/types/interfaces';
import testData from '../fixtures/data/manuscript-table.json';
import { JOURNAL_PATHS } from '../fixtures/journal-config/journal-configs';
import { ACSTestHelper } from '../helpers/ACSTestHelper';
import { ManuscriptTypeEnum } from '../fixtures/types/enums';

setup('create initial article manuscript', async ({ pageManager }) => {
  const helper = new ACSTestHelper(pageManager);
  const title =
    process.env.MANUSCRIPT_TITLE || testData.manuscripts.defaultTitle;

  await pageManager.home.navigateTo(JOURNAL_PATHS.ACS_ES);
  await helper.waitForAllExpectedCalls();
  await pageManager.manuscriptManager.manuscriptType.waitForReady();
  await pageManager.manuscriptManager.manuscriptType.selectManuscriptType(
    ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS,
  );
  await pageManager.manuscriptManager.article.createDraftArticle({
    manuscriptTitle: title,
  });

  console.log('Created manuscript:', title);
});
