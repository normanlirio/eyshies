import { test } from '@/system/fixtures/types/interfaces';
import { ManuscriptTypeEnum } from '@/system/fixtures/types/enums';
import { expect } from '@playwright/test';
import { JOURNAL_PATHS } from '@/system/fixtures/journal-config/journal-configs';
import { FieldTypeAssertion } from '@/system/pages/submission/FieldTypeAssertion';
import { FieldRenderCases } from '@/system/pages/submission/sections/FieldRenderCases';

test.describe('Field Type Rendering - journal-forms-api.json', () => {
  test('All field types render correctly for ARTICLE manuscript type', async ({
    pageManager,
  }) => {
    await pageManager.home.navigateTo(JOURNAL_PATHS.ACS_ES);
    await pageManager.manuscriptManager.manuscriptType.waitForReady();
    await pageManager.manuscriptManager.manuscriptType.selectManuscriptType(
      ManuscriptTypeEnum.ARTICLE,
    );

    const assertion = new FieldTypeAssertion(pageManager.getPage());

    for (const { fieldType, section } of FieldRenderCases.visible) {
      const selector = FieldTypeAssertion.SELECTORS[fieldType]!;
      await test.step(`${fieldType} renders as ${selector}`, async () => {
        await expect(
          assertion.getSectionLocator(section).locator(selector).first(),
        ).toBeVisible();
      });
    }

    for (const { fieldType, locator } of FieldRenderCases.hidden) {
      await test.step(`${fieldType} is hidden during the submission step`, async () => {
        await expect(pageManager.getPage().locator(locator)).toBeHidden();
      });
    }
  });
});
