/**
 * Shared full/minimal submission spec bodies. Every journal's spec is the same
 * flow with a different {@link JournalSubmissionDescriptor}, so each spec file
 * just calls `defineFullSubmissionSpec` / `defineMinimalSubmissionSpec`.
 */
import { expect } from '@playwright/test';
import { test } from '@/system/fixtures/types/interfaces';
import { ACSTestBase } from '@/system/helpers/ACSTestBase';
import { TIMEOUTS } from '@/system/constants/test-timeouts';
import {
  isIngestionProject,
  getTags,
  getSubmissionTags,
  getTodayFormatted,
  createIngestionTestData,
} from '@/system/utils/helper';
import { API_AUTHOR_TYPES_URL } from '@/system/fixtures/journal-config/api-endpoints';
import { logger } from '@/system/utils/logger.instance';
import {
  ACSTestContext,
  initializeTestContext,
  setupTest,
  teardownTest,
  startNetworkCapture,
  stopNetworkCapture,
  captureRequestPayload,
  startPayloadCapture,
} from '@/system/helpers/journal-setups/ACSTestSetup';
import { INCLUDE_SUBMISSION_TAGS } from '@/system/fixtures/journal-config/toggles';
import {
  JournalSubmissionDescriptor,
  RadioFormSpec,
} from '@/system/fixtures/journal-config/submission-descriptors';
import { ManuscriptTestConfig } from '@/system/fixtures/types/interfaces';

/**
 * The submission receipt spells a journal's "&" out as "and" — it renders
 * "Submitted To ACS Applied Materials and Interfaces" for a journal whose
 * official title (and the one every locator elsewhere uses) is
 * "ACS Applied Materials & Interfaces". Normalising the SAME way on both
 * sides compares the journal name rather than the punctuation.
 *
 * Only " & " with spaces around it is touched, so "ACS ES&T Air" is left
 * alone, and the direction is "&" -> "and" so a title that genuinely reads
 * "and" ("Journal of Agricultural and Food Chemistry") is unchanged.
 */
function normalizeAmpersand(text: string): string {
  return text.replace(/ & /g, ' and ');
}

/** Build the `initializeTestContext` options, passing only the keys a journal defines. */
function buildInitOptions(descriptor: JournalSubmissionDescriptor) {
  const options: {
    specialIssuePattern?: string;
    sectionPattern?: string;
    journal?: string;
  } = {};
  if (descriptor.specialIssuePattern !== undefined) {
    options.specialIssuePattern = descriptor.specialIssuePattern;
  }
  if (descriptor.sectionPattern !== undefined) {
    options.sectionPattern = descriptor.sectionPattern;
  }
  if (descriptor.apiJournalId !== undefined) {
    options.journal = descriptor.apiJournalId;
  }
  return options;
}

/** Translate a journal's {@link RadioFormSpec} into `fillManuscriptInfoRadioForm` args. */
function buildRadioFormArgs(
  radioForm: RadioFormSpec,
  config: ManuscriptTestConfig,
  manuscriptInfo: unknown,
) {
  switch (radioForm.kind) {
    case 'coverArt':
      return { manuscriptInfo, coverArtSubmission: config.hasCoverArt };
    case 'cif':
      return { manuscriptInfo, hasCIFDataCollection: config.hasCIF };
    case 'dataAvailability':
      return {
        manuscriptInfo,
        hasDataAvailability: config.hasManuscriptInfoRadioForms,
        hasCIFDataCollection: config.hasManuscriptInfoRadioForms,
        hasPrimaryResearchData: config.hasManuscriptInfoRadioForms,
        ...(radioForm.radioFormSet
          ? { radioFormSet: radioForm.radioFormSet }
          : {}),
      };
  }
}

/**
 * Register the full-submission suite for one journal: fills every required and
 * optional field, submits, and verifies the review screen + submission request.
 */
export function defineFullSubmissionSpec(
  descriptor: JournalSubmissionDescriptor,
): void {
  const { code, label, testData } = descriptor;
  const { MANUSCRIPT_KEYWORDS, MSC_AUTHORS, MSC_FUNDING_INFO } = testData;

  test.describe(`${label} - Full Submission Tests`, () => {
    descriptor.configs.forEach((config) => {
      const tags = getTags(config.type, code, INCLUDE_SUBMISSION_TAGS);
      const testName = `Verify that users can submit a manuscript after completing all required and optional fields for ${config.type} in ${label}`;
      const testFn = config.runTest ? test : test.skip;

      testFn(
        testName,
        { tag: tags },
        async ({ pageManager, page }, testInfo) => {
          const ctx = initializeTestContext(buildInitOptions(descriptor));
          const editors = descriptor.loadEditors();
          const ingestionData = createIngestionTestData(code, editors);
          ctx.reviewers = ingestionData.reviewers;
          ctx.preferredEditors = ingestionData.preferredEditors;
          ctx.nonPreferredEditors = editors.slice(4, 8);
          const nonPreferredReviewers = createIngestionTestData(
            code,
            editors,
          ).reviewers.slice(0, 2);

          await setupTest(pageManager, testInfo, ctx, descriptor.path, label);

          try {
            ctx.testBase = new ACSTestBase(
              `Full submission test for ${config.type}`,
              pageManager,
            );
            logger.info(`Starting full submission test for ${config.type}`);

            const manuscriptManager = pageManager.manuscriptManager;
            const manuscript = manuscriptManager[config.manuscriptKey];
            ctx.currentManuscript = manuscript;

            await startNetworkCapture(manuscript, ctx);

            await ctx.testBase.measureStep(
              'Wait for initial API calls',
              async () => {
                await manuscript.waitForApiResponse('');
              },
            );

            await ctx.testBase.measureStep('Select manuscript type', async () => {
              await manuscriptManager.manuscriptType.waitForReady();
              await manuscriptManager.manuscriptType.selectManuscriptType(
                config.type,
              );
            });

            await ctx.testBase.measureStep(
              'Wait for author types API',
              async () => {
                await manuscript.waitForApiResponse(API_AUTHOR_TYPES_URL);
              },
            );

            const modal = pageManager.modal;
            const fileUpload = manuscript.fileUpload;
            const manuscriptInfo = manuscript.manuscriptInfo;
            const authorInfo = manuscript.authorInfo;
            const fundingInfo = manuscript.fundingInfo;
            const reviewSubmission = pageManager.reviewSubmission;
            const detailsComments = manuscript.detailsComments;
            const termsAndConditions = manuscript.termsAndConditions;

            await ctx.testBase.measureStep(
              'Setup author information',
              async () => {
                await ctx.helper.setupAuthorInfo(authorInfo);
              },
            );

            const { title, originalTitle, timestamp } =
              await ctx.testBase.measureStep('Setup manuscript info', async () =>
                ctx.helper.setupManuscriptInfo({
                  manuscriptInfo,
                  journalType: code,
                  manuscriptType: config.type,
                  hasAbstract: config.hasAbstract,
                  hasSectionSelection: config.hasSectionSelection,
                  hasSpecialIssueSelection: config.hasSpecialIssueSelection,
                  sectionSelection: ctx.sectionSelection!,
                  specialIssueSelection: ctx.specialIssueSelection!,
                }),
              );

            await ctx.helper.fillManuscriptInfoRadioForm(
              buildRadioFormArgs(descriptor.radioForm, config, manuscriptInfo),
            );

            await ctx.testBase.measureStep('Upload files', async () => {
              await ctx.helper.performFileUploads(fileUpload, modal);
            });

            await ctx.testBase.measureStep(
              'Fill reviewers and editors',
              async () => {
                await ctx.helper.fillReviewersAndEditors(
                  manuscript,
                  ctx.reviewers,
                  ctx.preferredEditors,
                  {
                    hasReviewers: config.hasReviewerSuggestions,
                    hasEditors: config.hasEditorPreferences,
                  },
                );
                if (config.hasReviewerSuggestions) {
                  for (const reviewer of nonPreferredReviewers) {
                    await (manuscript as any).reviewerSuggestions.addReviewer(
                      false,
                      {
                        Email: reviewer.email,
                        'First or Given Name': reviewer.firstName,
                        'Last or Family Name': reviewer.lastName,
                      },
                    );
                  }
                }
                if (config.hasEditorPreferences) {
                  await (manuscript as any).editorPreferences.selectEditors(
                    ctx.nonPreferredEditors,
                    false,
                  );
                }
              },
            );

            await ctx.testBase.measureStep(
              'Add funding information',
              async () => {
                await ctx.helper.addFunders(fundingInfo, config.funders);
              },
            );

            await ctx.testBase.measureStep(
              'Fill details and comments',
              async () => {
                await ctx.helper.fillDetailsComments(
                  detailsComments,
                  config.detailsCommentsSet,
                  config.fieldsToFill,
                );
              },
            );

            await ctx.testBase.measureStep(
              'Wait for uploads to complete',
              async () => {
                await ctx.helper.waitForUploadComplete();
              },
            );

            await manuscript.clickReviewSubmission();

            for (const author of MSC_AUTHORS) {
              await expect(
                reviewSubmission.getAuthorByName(author.fullName),
              ).toContainText(author.fullName);
            }

            const preferredReviewers =
              await reviewSubmission.getPreferredReviewerTexts();
            preferredReviewers.forEach((item, index) => {
              expect(item).toContain(ctx.reviewers[index].fullName);
            });

            if (config.hasReviewerSuggestions) {
              const nonPreferredTexts =
                await reviewSubmission.getNonPreferredReviewerTexts();
              nonPreferredTexts.forEach((item, index) => {
                expect(item).toContain(nonPreferredReviewers[index].fullName);
              });
            }

            const funders = await reviewSubmission.getFunderListTexts();
            funders.forEach((item, index) => {
              expect(item).toContain(MSC_FUNDING_INFO[index].funder);
            });

            const editorTexts = await reviewSubmission.getEditorListText(false);
            editorTexts.forEach((item, index) => {
              expect(item).toContain(ctx.nonPreferredEditors[index].display);
            });

            startPayloadCapture(manuscript, ctx);

            await ctx.testBase.measureStep('Submit manuscript', async () => {
              await ctx.helper.submitManuscript(manuscript, termsAndConditions);
            });

            await captureRequestPayload(manuscript, ctx);

            await expect(manuscript.completeSubmissionForm).toBeVisible({
              timeout: TIMEOUTS.SUBMISSION_COMPLETE,
            });

            if (isIngestionProject()) {
              await ctx.helper.saveManuscriptData(
                code,
                config.type,
                title,
                originalTitle,
                timestamp,
                {
                  authors: MSC_AUTHORS,
                  reviewers: config.hasReviewerSuggestions ? ctx.reviewers : null,
                  preferredEditors: config.hasEditorPreferences
                    ? ctx.preferredEditors
                    : null,
                  nonPreferredEditors: config.hasEditorPreferences
                    ? ctx.nonPreferredEditors
                    : null,
                  funders: config.funders ? MANUSCRIPT_KEYWORDS.fundingInfo : null,
                },
              );
            }

            const textContents = await manuscript.getFormItemTexts();

            const expectedTexts = [
              title,
              descriptor.title,
              getTodayFormatted(),
              `${MANUSCRIPT_KEYWORDS.correspondingAuthor} (Corresponding Author)`,
              manuscript.authorName,
            ];

            // Remove the last element which contains duplicate author info.
            // This is a known issue with the form rendering.
            textContents.pop();

            const submissionDetails = {
              title,
              manuscriptType: config.type,
              timestamp,
              duration: `${ctx.testBase.getElapsedTime()}ms`,
            };

            await test.info().attach(`${label} Full Submission Details`, {
              body: JSON.stringify(submissionDetails, null, 2),
              contentType: 'application/json',
            });

            logger.info(
              'Full submission test completed successfully',
              submissionDetails,
            );

            for (const [index, text] of textContents.entries()) {
              expect(normalizeAmpersand(text)).toContain(
                normalizeAmpersand(expectedTexts[index]),
              );
              logger.debug(
                `Validated text at index ${index}: ${expectedTexts[index]}`,
              );
            }

            await stopNetworkCapture(manuscript, ctx);

            const submissionRequest = ctx.capturedNetworkData.find(
              (req) =>
                req.method === 'POST' &&
                req.url.includes('publications?userId'),
            );
            expect(submissionRequest).toBeDefined();
            expect(submissionRequest?.response?.status).toBeGreaterThanOrEqual(
              200,
            );
            expect(submissionRequest?.response?.status).toBeLessThan(300);
            expect(submissionRequest?.response?.body).toBeTruthy();
          } finally {
            await teardownTest(page, testInfo, ctx, code);
          }
        },
      );
    });
  });
}

/**
 * Register the minimal-submission suite for one journal: fills only the required
 * fields (single corresponding author, file-only upload) and verifies success.
 */
export function defineMinimalSubmissionSpec(
  descriptor: JournalSubmissionDescriptor,
): void {
  const { code, label, testData } = descriptor;
  const { MANUSCRIPT_KEYWORDS, MSC_AUTHORS } = testData;

  test.describe(`${label} - Minimal Submission Tests`, () => {
    let context: ACSTestContext;

    test.beforeAll(async () => {
      context = initializeTestContext(buildInitOptions(descriptor));
    });

    test.beforeEach(async ({ pageManager }, testInfo) => {
      await setupTest(pageManager, testInfo, context, descriptor.path, label);
    });

    test.afterEach(async ({ page }, testInfo) => {
      await teardownTest(page, testInfo, context, code);
    });

    descriptor.configs.forEach((config) => {
      const testName = `Verify successful submission of only required fields for ${config.type} in ${label}`;
      const testFn = config.runTest ? test : test.skip;
      const tags = getSubmissionTags(config.type);

      testFn(testName, { tag: tags }, async ({ pageManager }) => {
        context.testBase = new ACSTestBase(
          `Minimal submission test for ${config.type}`,
          pageManager,
        );
        logger.info(`Starting minimal submission test for ${config.type}`);

        const manuscriptManager = pageManager.manuscriptManager;
        const manuscript = manuscriptManager[config.manuscriptKey];
        context.currentManuscript = manuscript;

        const modal = pageManager.modal;
        const fileUpload = manuscript.fileUpload;
        const manuscriptInfo = manuscript.manuscriptInfo;
        const authorInfo = manuscript.authorInfo;
        const reviewSubmission = pageManager.reviewSubmission;
        const detailsComments = manuscript.detailsComments;
        const termsAndConditions = manuscript.termsAndConditions;

        await startNetworkCapture(manuscript, context);

        await context.testBase.measureStep(
          'Select manuscript type',
          async () => {
            await manuscriptManager.manuscriptType.waitForReady();
            await manuscriptManager.manuscriptType.selectManuscriptType(
              config.type,
            );
          },
        );

        await context.testBase.measureStep(
          'Wait for author types API',
          async () => {
            await manuscript.waitForApiResponse(API_AUTHOR_TYPES_URL);
          },
        );

        const { title } = await context.testBase.measureStep(
          'Setup manuscript info and upload (file only)',
          () =>
            context.helper.setupMinimalManuscript({
              manuscriptInfo,
              fileUpload,
              modal,
              journalType: code,
              manuscriptType: config.type,
              hasAbstract: config.hasAbstract,
              hasSectionSelection: config.hasSectionSelection,
              hasSpecialIssueSelection: config.hasSpecialIssueSelection,
              sectionSelection: context.sectionSelection!,
              specialIssueSelection: context.specialIssueSelection!,
            }),
        );

        await context.helper.fillManuscriptInfoRadioForm(
          buildRadioFormArgs(descriptor.radioForm, config, manuscriptInfo),
        );

        // Minimal submission: leave only the corresponding author.
        await authorInfo.ensureCorrespondingAuthorOnly(MSC_AUTHORS);

        await context.testBase.measureStep(
          'Fill details and comments',
          async () => {
            await context.helper.fillDetailsComments(
              detailsComments,
              config.detailsCommentsSet,
              config.fieldsToFill,
            );
          },
        );

        await context.testBase.measureStep(
          'Wait for uploads to complete',
          async () => {
            await context.helper.waitForUploadComplete();
          },
        );

        await manuscript.clickReviewSubmission();

        await expect(
          reviewSubmission.getAuthorByName(
            MANUSCRIPT_KEYWORDS.correspondingAuthor,
          ),
        ).toContainText(MANUSCRIPT_KEYWORDS.correspondingAuthor);

        if (config.hasReviewerSuggestions) {
          const preferredReviewers =
            await reviewSubmission.getPreferredReviewerTexts();
          preferredReviewers.forEach((item: string, index: number) => {
            expect(item).toContain(context.reviewers[index].fullName);
          });
        }

        if (config.hasEditorPreferences) {
          const editorTexts = await reviewSubmission.getEditorListText(true);
          editorTexts.forEach((item: string, index: number) => {
            expect(item).toContain(context.preferredEditors[index].display);
          });
        }

        startPayloadCapture(manuscript, context);

        await context.testBase.measureStep('Submit manuscript', async () => {
          await context.helper.submitManuscript(manuscript, termsAndConditions);
        });

        await captureRequestPayload(manuscript, context);

        await expect(manuscript.completeSubmissionForm).toBeVisible({
          timeout: TIMEOUTS.SUBMISSION_COMPLETE,
        });

        const textContents = await manuscript.getFormItemTexts();
        const expectedTexts = [
          title,
          descriptor.title,
          getTodayFormatted(),
          `${MANUSCRIPT_KEYWORDS.correspondingAuthor} (Corresponding Author)`,
          manuscript.authorName,
        ];

        textContents.pop(); // last item is duplicate author info

        for (const [index, text] of textContents.entries()) {
          expect(normalizeAmpersand(text)).toContain(
            normalizeAmpersand(expectedTexts[index]),
          );
          logger.debug(
            `Validated text at index ${index}: ${expectedTexts[index]}`,
          );
        }

        const submissionDetails = {
          title,
          manuscriptType: config.type,
          duration: `${context.testBase.getElapsedTime()}ms`,
        };

        await test.info().attach(`${label} Minimal Submission Details`, {
          body: JSON.stringify(submissionDetails, null, 2),
          contentType: 'application/json',
        });

        logger.info(
          'Minimal submission test completed successfully',
          submissionDetails,
        );
        await stopNetworkCapture(manuscript, context);
      });
    });
  });
}
