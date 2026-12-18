import { test } from '../../../../fixtures/types/interfaces';
import { ManuscriptTypeEnum } from '@/system/fixtures/types/enums';
import {
  FUNDING_INFO,
  MANUSCRIPT_KEYWORDS,
} from '@/system/fixtures/specfile-testdata/acs-es';
import { expect } from '@playwright/test';
import { JOURNAL_PATHS } from '@/system/fixtures/journal-config/journal-configs';

test.describe.serial('Sections - Funding Information', () => {
  test.beforeEach(async ({ pageManager }) => {
    await pageManager.home.navigateTo(JOURNAL_PATHS.ACS_ES);
  });
  test('should verify end to end for Funding information', async ({
    pageManager,
  }) => {
    const workflow = pageManager.manuscriptManager.additionsCorrections;
    const fundingInfo = workflow.fundingInfo;
    await pageManager.manuscriptManager.manuscriptType.waitForReady();
    await pageManager.manuscriptManager.manuscriptType.selectManuscriptType(
      ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS,
    );

    for (const [index, item] of MANUSCRIPT_KEYWORDS.fundingInfo.entries()) {
      await fundingInfo.fillFunder(index, item.funder);
      await fundingInfo.selectFromTypeahead(item.typeAheadItem);
      await fundingInfo.fillGrantID(index, item.grantId);
      if (index < MANUSCRIPT_KEYWORDS.fundingInfo.length - 1) {
        await fundingInfo.clickAddFunderButton();
      }
    }

    for (const [index, { funder, grantId }] of FUNDING_INFO.entries()) {
      await expect(fundingInfo.getFunder(index)).toHaveValue(funder);
      await expect(fundingInfo.getGrantID(index)).toHaveValue(grantId);
    }
  });
});
