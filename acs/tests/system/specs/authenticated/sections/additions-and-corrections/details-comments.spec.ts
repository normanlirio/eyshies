import { test } from '@/system/fixtures/types/interfaces';
import { expect } from '@playwright/test';
import { ManuscriptTypeEnum } from '../../../../fixtures/types/enums';
import { DETAILS_COMMENTS_SET1 } from '@/system/fixtures/section-testdata/details-comments';
import { JOURNAL_PATHS } from '@/system/fixtures/journal-config/journal-configs';

test.describe.serial('Sections - Details and Comments', () => {
  test.beforeEach(async ({ pageManager }) => {
    await pageManager.home.navigateTo(JOURNAL_PATHS.ACS_ES);
  });

  test('should verify end to end for details and comments', async ({
    pageManager,
  }) => {
    const workflow = pageManager.manuscriptManager.additionsCorrections;
    await pageManager.manuscriptManager.manuscriptType.waitForReady();

    await pageManager.manuscriptManager.manuscriptType.selectManuscriptType(
      ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS,
    );
    const openAccessMandates = DETAILS_COMMENTS_SET1.find(
      (item) => item.parentField === 'Open Access Mandates',
    );
    const openAccessChargePayment = DETAILS_COMMENTS_SET1.find(
      (item) => item.parentField === 'Open Access Publication Charge Payment',
    );
    const previousSubmission = DETAILS_COMMENTS_SET1.find(
      (item) => item.parentField === 'Previous Submission to This Journal',
    );
    const previousSubmissionDetails = DETAILS_COMMENTS_SET1.find(
      (item) => item.parentField === 'Previous Submission Details',
    );
    await workflow.detailsComments.clickRadioOption(
      openAccessMandates!.parentField,
      openAccessMandates!.options[0],
    );
    await workflow.detailsComments.clickRadioOption(
      openAccessChargePayment!.parentField,
      openAccessChargePayment!.options[0],
    );
    await workflow.detailsComments.clickRadioOption(
      previousSubmission!.parentField,
      previousSubmission!.options[0],
    );

    await workflow.detailsComments.fillSubmissionDetails(
      previousSubmissionDetails!.options[0],
    );

    await expect(workflow.detailsComments.getDetailsTextarea()).toHaveValue(
      previousSubmissionDetails!.options[0],
    );
    await expect(workflow.detailsComments.getDetailsTextarea()).toBeVisible();

    await expect(
      workflow.detailsComments.getFieldSet(openAccessMandates!.parentField),
    ).toBeVisible();
    await expect(
      workflow.detailsComments.getFieldSet(
        openAccessChargePayment!.parentField,
      ),
    ).toBeVisible();
    await expect(
      workflow.detailsComments.getFieldSet(previousSubmission!.parentField),
    ).toBeVisible();

    await expect(
      workflow.detailsComments.getRadioOptionLocator(
        openAccessMandates!.parentField,
        openAccessMandates!.options[0],
      ),
    ).toBeChecked();
    await expect(
      workflow.detailsComments.getRadioOptionLocator(
        openAccessChargePayment!.parentField,
        openAccessChargePayment!.options[0],
      ),
    ).toBeChecked();
    await expect(
      workflow.detailsComments.getRadioOptionLocator(
        previousSubmission!.parentField,
        previousSubmission!.options[0],
      ),
    ).toBeChecked();
  });
});
