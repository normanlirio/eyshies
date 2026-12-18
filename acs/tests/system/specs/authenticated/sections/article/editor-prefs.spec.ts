import { test } from '../../../../fixtures/types/interfaces';
import { ManuscriptTypeEnum } from '@/system/fixtures/types/enums';
import { expect } from '@playwright/test';
import { JOURNAL_PATHS } from '@/system/fixtures/journal-config/journal-configs';
import { JOURNAL_CODE } from '@/system/fixtures/config/journal-titles';
import { logger } from '@/system/utils/logger.instance';
import {
  ACSTestContext,
  initializeTestContext,
  setupTest,
  teardownTest,
} from '@/system/helpers/journal-setups/ACSTestSetup';
import { getEditors } from '@/system/fixtures/loaders/editors-api-loader';

test.describe.serial('Sections - Editor Preferences', () => {
  let context: ACSTestContext;

  test.beforeAll(async () => {
    context = initializeTestContext();
  });

  test.beforeEach(async ({ pageManager }, testInfo) => {
    await setupTest(
      pageManager,
      testInfo,
      context,
      JOURNAL_PATHS.ACS_ES,
      'ACS ES',
    );
    await pageManager.manuscriptManager.manuscriptType.waitForReady();
    await pageManager.manuscriptManager.manuscriptType.selectManuscriptType(
      ManuscriptTypeEnum.ARTICLE,
    );
  });

  test.afterEach(async ({ page }, testInfo) => {
    await teardownTest(page, testInfo, context, JOURNAL_CODE.ES);
  });

  test('should verify adding only non-preferred editors', async ({
    pageManager,
  }) => {
    const editors = getEditors();
    const nonPreferredEditors = editors.slice(0, 4);

    const workflow = pageManager.manuscriptManager.article;
    const editorPreferences = workflow.editorPreferences;

    await editorPreferences.selectEditors(nonPreferredEditors, false);

    const addedEditors: string[] = await editorPreferences.allAddedEditors;
    expect(addedEditors).toHaveLength(nonPreferredEditors.length);
    addedEditors.forEach((editor, index) => {
      expect(editor).toContain(nonPreferredEditors[index].full);
    });

    logger.info(`Verified ${addedEditors.length} non-preferred editors added successfully`);
  });

  test('should verify adding multiple preferred and non-preferred editors', async ({
    pageManager,
  }) => {
    const editors = getEditors();
    const preferredEditors = editors.slice(0, 4);
    const nonPreferredEditors = editors.slice(4, 8);
    const allEditors = [...preferredEditors, ...nonPreferredEditors];

    logger.info(`Using ${editors.length} editors loaded from API data`);

    const workflow = pageManager.manuscriptManager.article;
    const editorPreferences = workflow.editorPreferences;

    await editorPreferences.selectEditors(preferredEditors, true);
    await editorPreferences.selectEditors(nonPreferredEditors, false);

    const addedEditors: string[] = await editorPreferences.allAddedEditors;
    addedEditors.forEach((editor, index) => {
      expect(editor).toContain(allEditors[index].full);
    });

    logger.info(`Verified ${addedEditors.length} editors added successfully`);
  });
});
