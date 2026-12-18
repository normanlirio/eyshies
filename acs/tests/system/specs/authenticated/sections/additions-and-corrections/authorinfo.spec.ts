import { test } from '../../../../fixtures/types/interfaces';
import { expect } from '@playwright/test';
import { ManuscriptTypeEnum } from '../../../../fixtures/types/enums';
import { ORG_WARSAW } from '../../../../fixtures/config/organization';
import { AUTHORS } from '../../../../fixtures/config/authors';

import {
  generateRandomEmail,
  generateRandomFirstName,
  generateRandomLastName,
} from '@/system/utils/helper';
import { JOURNAL_PATHS } from '@/system/fixtures/journal-config/journal-configs';

test.describe.skip('Sections - Author Information', () => {
  test.beforeEach(async ({ pageManager }) => {
    await pageManager.home.navigateTo(JOURNAL_PATHS.ACS_ES);
  });

  test('should verify adding author and corresponding author', async ({
    pageManager,
  }) => {
    const workflow = pageManager.manuscriptManager.additionsCorrections;

    const affiliations = pageManager.affiliations;

    await pageManager.manuscriptManager.manuscriptType.waitForReady();
    await pageManager.manuscriptManager.manuscriptType.selectManuscriptType(
      ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS,
    );
    await test.step('Delete default author form', async () => {
      await workflow.authorInfo.clickAuthorInfoDeleteBtn();
    });

    await test.step('Click Add author button', async () => {
      await workflow.authorInfo.clickAddAuthorBtn();
    });

    await expect(workflow.authorInfo.getAuthorForm()).toBeVisible();

    const authorEmail = generateRandomEmail();
    const authorFirstName = generateRandomFirstName();
    const authorLastName = generateRandomLastName();
    const authorFullName = `${authorFirstName} ${authorLastName}`;

    await test.step('Fill Author Form', async () => {
      const fieldMappings = {
        Email: authorEmail,
        'First or Given Name': authorFirstName,
        'Last or Family Name': authorLastName,
      };

      for (const [field, value] of Object.entries(fieldMappings)) {
        await workflow.authorInfo.fillFormField(field, value);
      }
    });

    await test.step('Add Affiliation', async () => {
      await workflow.authorInfo.clickAddAffiliationBtn();
      await affiliations.fillAffiliationWithOrganization(
        ORG_WARSAW[0].affiliate[1],
      );
      await affiliations.clickAffiliationFormActionBtn();
      await workflow.authorInfo.clickActionButton();
    });

    await expect(
      workflow.authorInfo.getAuthorCard(authorFirstName),
    ).toBeVisible();

    await expect(
      workflow.authorInfo.getAuthorCard(authorFirstName),
    ).toContainText(authorFirstName);

    const authorCardName = `${authorFirstName} ${authorLastName}(${AUTHORS[0].info.role})`;
    await expect(workflow.authorInfo.getAuthorCard(authorFirstName)).toHaveText(
      authorCardName,
    );

    await workflow.authorInfo.clickAddAuthorBtn();
    await expect(workflow.authorInfo.getAuthorForm()).toBeVisible();

    await workflow.authorInfo.clickAuthorRole({
      role: 'Corresponding Author',
    });

    const caEmail = generateRandomEmail();
    const caFirstName = generateRandomFirstName();
    const caLastName = generateRandomLastName();
    const caFullName = `${caFirstName} ${caLastName}`;

    await test.step('Add Corresponding Author', async () => {
      const caFieldMappings = {
        Email: caEmail,
        'First or Given Name': caFirstName,
        'Last or Family Name': caLastName,
      };
      for (const [field, value] of Object.entries(caFieldMappings)) {
        await workflow.authorInfo.fillFormField(field, value);
      }
    });

    await test.step('Add Affiliation for Corresponding Author', async () => {
      await workflow.authorInfo.clickAddAffiliationBtn();
      await affiliations.fillAffiliationWithOrganization(
        ORG_WARSAW[0].affiliate[0],
      );
      await affiliations.clickAffiliationFormActionBtn();
      await workflow.authorInfo.clickActionButton();
    });

    await expect(
      workflow.authorInfo.getAuthorCard(authorFullName),
    ).toContainText(authorFullName);
    await expect(workflow.authorInfo.getAuthorCard(caFullName)).toContainText(
      caFullName,
    );
  });
});
