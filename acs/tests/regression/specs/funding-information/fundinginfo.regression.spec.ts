import { test } from '@regression/fixtures/regression.fixture';
import { expect } from '@playwright/test';
import { ManuscriptTypeEnum } from '@fixtures/types/enums';
import { JOURNAL_PATHS } from '@fixtures/journal-config/journal-configs';
import { JOURNAL_CODE } from '@fixtures/config/journal-titles';
import { MANUSCRIPT_KEYWORDS } from '@fixtures/specfile-testdata/acs-es';
import { DETAILS_COMMENTS_SET1 } from '@fixtures/section-testdata/details-comments';
import { BASIC_FIELDS } from '@fixtures/journal-config/config-builder';
import {
  FUNDER_1,
  FUNDER_2,
  FUNDING_ERRORS,
  REPEATED_GRANT_ID,
  RESOLVED_FUNDERS,
  UNIQUE_GRANT_ID,
} from '@regression/data/funding-information.data';
import { ACSTestHelper } from '@/system/helpers/ACSTestHelper';
import { FundingInfo } from '@/system/pages/submission/sections/FundingInfo';
import { trace } from '@utils/traceability';

// Every test carries three tags: its Test Case ID from
// ACS_Test_Cases_Documentation.csv, the suite (@regression) and whether it
// walks the happy path (@positive) or a validation path (@negative).
// Run one case with:
//   npx playwright test --project=regression --grep '@TC_122'

const MANUSCRIPT_TYPE = ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS;

// TC_120 fills every other required section before it can prove Funding is
// optional, and that starts with a manuscript upload the extractor then works
// through — routinely longer than the 150s default test timeout.
const FULL_FORM_TIMEOUT = 300_000;

/** Fill one funding row: funder from the typeahead, then its grant ID. */
async function addFunding(
  fundingInfo: FundingInfo,
  index: number,
  funder: { funder: string; typeAheadItem: string },
  grantId: string,
) {
  await fundingInfo.fillFunder(index, funder.funder);
  await fundingInfo.selectFromTypeahead(funder.typeAheadItem);
  await fundingInfo.fillGrantID(index, grantId);
}

test.describe('Regression - Funding Information', () => {
  test.beforeEach(async ({ pageManager }) => {
    await pageManager.home.navigateTo(JOURNAL_PATHS.ACS_ES);
    await pageManager.manuscriptManager.manuscriptType.waitForReady();
    await pageManager.manuscriptManager.manuscriptType.selectManuscriptType(
      MANUSCRIPT_TYPE,
    );
  });

  test(
    'should reach Review Submission with the Funding Information left empty',
    trace('TC_120', {
      suite: 'regression',
      kind: 'positive',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      test.setTimeout(FULL_FORM_TIMEOUT);
      const workflow = pageManager.manuscriptManager.additionsCorrections;
      const fundingInfo = workflow.fundingInfo;
      const helper = new ACSTestHelper(pageManager);

      // Funding is only provably optional once everything that IS required has
      // been filled — otherwise Review Submission would be blocked by those
      // fields instead, and the test would prove nothing about Funding.
      await test.step('Fill every required section except Funding', async () => {
        await helper.performFileUploads(workflow.fileUpload, pageManager.modal);
        await helper.setupManuscriptInfo({
          manuscriptInfo: workflow.manuscriptInfo,
          journalType: JOURNAL_CODE.ES,
          manuscriptType: MANUSCRIPT_TYPE,
          hasSpecialIssueSelection: false,
        });
        // Extraction pre-populates authors and leaves the co-author without an
        // email, which trips "All Authors must have an email address".
        await workflow.authorInfo.ensureCorrespondingAuthorOnly();
        await helper.fillDetailsComments(
          workflow.detailsComments,
          DETAILS_COMMENTS_SET1,
          BASIC_FIELDS,
        );
        await helper.waitForUploadComplete();
      });

      await test.step('Verify the Funding Information is still empty', async () => {
        await expect(fundingInfo.getFunder(0)).toHaveValue('');
        await expect(fundingInfo.getGrantID(0)).toHaveValue('');
      });

      await test.step('Continue to Review Submission', async () => {
        await workflow.clickReviewSubmission();
      });

      await test.step('Verify the form advanced and Funding raised no error', async () => {
        await expect(
          pageManager.reviewSubmission.getAuthorByName(
            MANUSCRIPT_KEYWORDS.correspondingAuthor,
          ),
        ).toContainText(MANUSCRIPT_KEYWORDS.correspondingAuthor);
        await expect(fundingInfo.getRowValidationError(0)).toHaveCount(0);
      });
    },
  );

  test(
    'should add multiple funders with their grant IDs',
    trace('TC_121', {
      suite: 'regression',
      kind: 'positive',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      const fundingInfo =
        pageManager.manuscriptManager.additionsCorrections.fundingInfo;

      await test.step('Fill the first funder, then add a second row', async () => {
        await addFunding(fundingInfo, 0, FUNDER_1, FUNDER_1.grantId);
        await fundingInfo.clickAddFunderButton();
        await addFunding(fundingInfo, 1, FUNDER_2, FUNDER_2.grantId);
      });

      await test.step('Verify both rows kept their funder and grant ID', async () => {
        await expect(fundingInfo.fundingRows).toHaveCount(
          RESOLVED_FUNDERS.length,
        );
        for (const [index, { funder, grantId }] of RESOLVED_FUNDERS.entries()) {
          await expect(fundingInfo.getFunder(index)).toHaveValue(funder);
          await expect(fundingInfo.getGrantID(index)).toHaveValue(grantId);
        }
      });
    },
  );

  test(
    'should reject a grant ID repeated on a second row for the same funder',
    trace('TC_122', {
      suite: 'regression',
      kind: 'negative',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      const workflow = pageManager.manuscriptManager.additionsCorrections;
      const fundingInfo = workflow.fundingInfo;
      const duplicateError = fundingInfo.getRowValidationError(
        1,
        FUNDING_ERRORS.DUPLICATE_GRANT,
      );

      // A grant ID is NOT unique on its own — the form keys the duplicate check
      // on the funder AND the grant together, so two DIFFERENT funders may
      // share one grant ID with no error at all (confirmed live 2026-09-28).
      // The typeahead drops a funder that is already picked, so two rows can
      // only carry the same funder while it is unset — which is the one shape
      // that reaches this message. The rows are also flagged "You must add a
      // funder."; assert the duplicate message specifically.
      await test.step('Repeat one grant ID across two rows with the same funder', async () => {
        await fundingInfo.fillGrantID(0, REPEATED_GRANT_ID);
        await fundingInfo.clickAddFunderButton();
        await fundingInfo.fillGrantID(1, REPEATED_GRANT_ID);
      });

      await test.step('Attempt to continue to Review Submission', async () => {
        await workflow.clickReviewSubmission();
      });

      await test.step('Verify the second row is flagged as a duplicate', async () => {
        await expect(duplicateError).toBeVisible();
      });

      await test.step('Give the second row its own grant ID and verify the error clears', async () => {
        await fundingInfo.fillGrantID(1, UNIQUE_GRANT_ID);
        await expect(duplicateError).toBeHidden();
      });
    },
  );

  test(
    'should accept a funder with no grant ID',
    trace('TC_123', { suite: 'regression', kind: 'positive' }),
    async ({ pageManager }) => {
      const workflow = pageManager.manuscriptManager.additionsCorrections;
      const fundingInfo = workflow.fundingInfo;

      await test.step('Add a funder and leave the grant ID empty', async () => {
        await fundingInfo.fillFunder(0, FUNDER_1.funder);
        await fundingInfo.selectFromTypeahead(FUNDER_1.typeAheadItem);
        await expect(fundingInfo.getGrantID(0)).toHaveValue('');
      });

      await test.step('Attempt to continue to Review Submission', async () => {
        await workflow.clickReviewSubmission();
      });

      await test.step('Verify the funding row raised no error', async () => {
        await expect(fundingInfo.getRowValidationError(0)).toHaveCount(0);
      });
    },
  );

  test(
    'should add a new funding row from "Add Funder and Grant ID"',
    trace('TC_124', { suite: 'regression', kind: 'positive' }),
    async ({ pageManager }) => {
      const fundingInfo =
        pageManager.manuscriptManager.additionsCorrections.fundingInfo;

      await test.step('Verify the section starts with a single row', async () => {
        await expect(fundingInfo.fundingRows).toHaveCount(1);
      });

      await test.step('Click "Add Funder and Grant ID"', async () => {
        await fundingInfo.clickAddFunderButton();
      });

      await test.step('Verify a second, empty row was added', async () => {
        await expect(fundingInfo.fundingRows).toHaveCount(2);
        await expect(fundingInfo.getFunder(1)).toHaveValue('');
        await expect(fundingInfo.getGrantID(1)).toHaveValue('');
      });
    },
  );

  test(
    'should delete a funding row',
    trace('TC_125', { suite: 'regression', kind: 'positive' }),
    async ({ pageManager }) => {
      const fundingInfo =
        pageManager.manuscriptManager.additionsCorrections.fundingInfo;
      const [, survivor] = RESOLVED_FUNDERS;

      await test.step('Add a second funder so there are two rows', async () => {
        await addFunding(fundingInfo, 0, FUNDER_1, FUNDER_1.grantId);
        await fundingInfo.clickAddFunderButton();
        await addFunding(fundingInfo, 1, FUNDER_2, FUNDER_2.grantId);
        await expect(fundingInfo.fundingRows).toHaveCount(2);
      });

      await test.step('Delete the first row', async () => {
        await fundingInfo.deleteFundingRow(0);
      });

      await test.step('Verify only the second funder is left', async () => {
        await expect(fundingInfo.fundingRows).toHaveCount(1);
        await expect(fundingInfo.getFunder(0)).toHaveValue(survivor.funder);
        await expect(fundingInfo.getGrantID(0)).toHaveValue(survivor.grantId);
      });
    },
  );
});
