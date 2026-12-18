import { TIMEOUTS } from '@/system/constants/test-timeouts';
import { APP_PATHS } from '@/system/fixtures/journal-config/journal-configs';

import {
  ManuscriptTableHeaders,
  ManuscriptTypeEnum,
} from '@/system/fixtures/types/enums';
import { test } from '@/system/fixtures/types/interfaces';

import { logger } from '@/system/utils/logger.instance';
import { expect } from '@playwright/test';
import manuscriptDataRaw from '@/system/fixtures/data/manuscript-storage.json';
import type { ManuscriptStorageData } from '@/system/fixtures/types/types';
const manuscriptData = manuscriptDataRaw as ManuscriptStorageData;

test.describe('ACS OL - Scholar1 Ingestion test', () => {
  test.beforeEach(async ({ pageManager }) => {
    logger.warn('Running ingestion test');
    await pageManager.home.navigateTo(APP_PATHS.DASHBOARD);
  });

  test('Verify correct information after ingesting submission to S1 for Communication, OL', async ({
    pageManager,
  }) => {
    logger.warn('Ingestion for OL: ' + manuscriptData.ACS_OL[0].title);
    const config = manuscriptData.ACS_OL.find(
      (item: any) => item.manuscriptType === ManuscriptTypeEnum.COMMUNICATION,
    );
    test.setTimeout(TIMEOUTS.INGESTION);
    logger.warn(`Title is ${config?.title}`);

    const editorialReview = pageManager.editorialReview;

    await expect(
      pageManager.authorDashboard.getManuscriptByTitleInColumn(
        ManuscriptTableHeaders.UNDER_CONSIDERATION,
        config!.title,
      ),
    ).toBeVisible();

    await pageManager.authorDashboard.clickManuscriptUntilEnabled(
      ManuscriptTableHeaders.UNDER_CONSIDERATION,
      config!.title,
    );

    await expect(editorialReview.mscTitle).toHaveText(config!.title);
    await expect(editorialReview.submissionType).toHaveText(
      config!.manuscriptType,
    );

    const correspondingAuthors = config!.authors!.filter(
      (a: any) => a.isCorresponding === true,
    );
    // → [Alex Rivera]

    const nonCorrespondingAuthors = config!.authors!.filter(
      (a: any) => a.isCorresponding === false,
    );
    // → [Jordan Smith]
    expect(await editorialReview.getCorrespondingAuthorFullName()).toBe(
      `${correspondingAuthors[0].fullName}`,
    );
    expect(
      await editorialReview.getCoAuthorByName(
        nonCorrespondingAuthors[0].fullName,
      ),
    ).toBe(`${nonCorrespondingAuthors[0].fullName}`);

    expect(await editorialReview.getSubmittingAgent()).toBe('Automation QA');

    if (config?.reviewers != null) {
      const requestedReviewers = await editorialReview.getRequestedReviewers();

      expect(requestedReviewers).toHaveLength(config!.reviewers.length);
      const actualReviewerTexts = requestedReviewers.map((e: any) => e.trim());
      const expectedFullNames = config!.reviewers.map((r: any) => r.fullName);

      expect(actualReviewerTexts.sort()).toEqual(expectedFullNames.sort());
    }

    if ((config as any)?.preferredEditors != null) {
      const actualNames = await editorialReview.getPreferredEditors();
      const displayNames = (config as any).preferredEditors.map((e: any) => e.display);

      expect(actualNames).toHaveLength((config as any).preferredEditors.length);
      expect(actualNames.sort()).toEqual(displayNames.sort());
    }

    if (config?.nonPreferredEditors != null) {
      const actualNames = await editorialReview.getNonPreferredEditors();
      const displayNames = config!.nonPreferredEditors!.map((e: any) => e.display);

      expect(actualNames).toHaveLength(config!.nonPreferredEditors!.length);
      expect(actualNames.sort()).toEqual(displayNames.sort());
    }
  });
});
