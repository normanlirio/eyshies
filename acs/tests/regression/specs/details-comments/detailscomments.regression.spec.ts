import { test } from '@regression/fixtures/regression.fixture';
import { expect } from '@playwright/test';
import { ManuscriptTypeEnum } from '@fixtures/types/enums';
import { JOURNAL_PATHS } from '@fixtures/journal-config/journal-configs';
import {
  DETAILS_ANSWERS,
  DETAILS_QUESTIONS,
} from '@fixtures/section-testdata/details-comments';
import {
  CONDITIONAL_DETAILS_FIELDS,
  DETAILS_ERRORS,
} from '@regression/data/details-comments.data';
import { trace } from '@utils/traceability';

// Every test carries three tags: its Test Case ID from
// ACS_Test_Cases_Documentation.csv, the suite (@regression) and whether it
// walks the happy path (@positive) or a validation path (@negative).
// Run one case with:
//   npx playwright test --project=regression --grep '@TC_117'

const MANUSCRIPT_TYPE = ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS;

test.describe('Regression - Details and Comments', () => {
  test.beforeEach(async ({ pageManager }) => {
    await pageManager.home.navigateTo(JOURNAL_PATHS.ACS_ES);
    await pageManager.manuscriptManager.manuscriptType.waitForReady();
    await pageManager.manuscriptManager.manuscriptType.selectManuscriptType(
      MANUSCRIPT_TYPE,
    );
  });

  // Both conditional fields follow the same rule — one answer mounts them, the
  // other unmounts them again — so they share one data-driven test. They differ
  // only in what they render as, which is what `revealedAs` selects below.
  for (const {
    tc,
    question,
    showsOn,
    hidesOn,
    revealed,
    revealedAs,
  } of CONDITIONAL_DETAILS_FIELDS) {
    test(
      `should show ${revealed} only when ${question} is answered ${showsOn}`,
      trace(tc, { suite: 'regression', kind: 'positive', priority: 'high' }),
      async ({ pageManager }) => {
        const detailsComments =
          pageManager.manuscriptManager.additionsCorrections.detailsComments;
        const conditionalField =
          revealedAs === 'radioGroup'
            ? detailsComments.getFieldSet(revealed)
            : detailsComments.getDetailsTextarea(revealed);

        await test.step(`Verify ${revealed} is not on the form yet`, async () => {
          await expect(conditionalField).toBeHidden();
        });

        await test.step(`Answer ${question} with "${showsOn}"`, async () => {
          await detailsComments.clickRadioOption(question, showsOn);
        });

        await test.step(`Verify ${revealed} is now shown`, async () => {
          await expect(conditionalField).toBeVisible();
        });

        await test.step(`Change the answer to "${hidesOn}" and verify it is hidden again`, async () => {
          await detailsComments.clickRadioOption(question, hidesOn);
          await expect(conditionalField).toBeHidden();
        });
      },
    );
  }

  test(
    'should block Review Submission while the required questions are unanswered',
    trace('TC_119', {
      suite: 'regression',
      kind: 'negative',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      const workflow = pageManager.manuscriptManager.additionsCorrections;
      const detailsComments = workflow.detailsComments;
      // The two questions this manuscript type renders up front. Both required.
      const requiredQuestions = [
        DETAILS_QUESTIONS.OPEN_ACCESS_MANDATES,
        DETAILS_QUESTIONS.PREVIOUS_SUBMISSION,
      ];

      await test.step('Attempt to continue to Review Submission with nothing answered', async () => {
        await workflow.clickReviewSubmission();
      });

      await test.step('Verify both required questions are flagged', async () => {
        for (const question of requiredQuestions) {
          // Every message here is pre-rendered hidden, so assert on the visible
          // node — matching the text alone passes against the hidden one.
          const error = detailsComments.getFieldValidationError(question);
          await expect(error).toBeVisible();
          await expect(error).toHaveText(DETAILS_ERRORS.REQUIRED);
        }
      });

      await test.step('Answer both questions and verify the errors clear', async () => {
        // "No" on both: answering Open Access Mandates with "Yes" would mount
        // Open Access Publication Charge Payment, which is required in turn and
        // would leave the section still flagged.
        for (const question of requiredQuestions) {
          await detailsComments.clickRadioOption(question, DETAILS_ANSWERS.NO);
          await expect(
            detailsComments.getFieldValidationError(question),
          ).toBeHidden();
        }
      });
    },
  );
});
