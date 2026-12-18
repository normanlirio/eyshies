import { expect, Page, Response } from '@playwright/test';
import { test } from '@/system/fixtures/types/interfaces';
import {
  API_ENDPOINTS,
  API_AUTHOR_TYPES_URL,
  API_EA_ID,
} from '@/system/fixtures/journal-config/api-endpoints';
import { JOURNAL_PATHS } from '@/system/fixtures/journal-config/journal-configs';
import { EA_SPECIAL_ISSUE_TITLE } from '@/system/fixtures/section-testdata/manuscript-info';
import * as journalConfigs from '@/system/fixtures/data/journal-configs-api.json';
import {
  ACSTestContext,
  initializeTestContext,
  setupTest,
  teardownTest,
} from '@/system/helpers/journal-setups/ACSTestSetup';
import { ACSTestBase } from '@/system/helpers/ACSTestBase';
import { JOURNAL_CODE } from '@/system/fixtures/config/journal-titles';
import { ACS_EA_MANUSCRIPT_CONFIGS } from '@/system/fixtures/journal-config/ea-config';
import { MSC_AUTHORS } from '@/system/fixtures/specfile-testdata/acs-ea';
import { ManuscriptTypeEnum, URLTypes } from '@/system/fixtures/types/enums';
import { TIMEOUTS } from '@/system/constants/test-timeouts';

const journals = [
  { id: API_ENDPOINTS.ES_ID, path: JOURNAL_PATHS.ACS_ES },
  { id: API_ENDPOINTS.AM_ID, path: JOURNAL_PATHS.ACS_AM },
  { id: API_ENDPOINTS.JO_ID, path: JOURNAL_PATHS.ACS_JO },
  { id: API_ENDPOINTS.JA_ID, path: JOURNAL_PATHS.ACS_JA },
  { id: API_ENDPOINTS.JF_ID, path: JOURNAL_PATHS.ACS_JF },
  { id: API_ENDPOINTS.SE_ID, path: JOURNAL_PATHS.ACS_SE },
  { id: API_ENDPOINTS.OL_ID, path: JOURNAL_PATHS.ACS_OL },
  { id: API_ENDPOINTS.EA_ID, path: JOURNAL_PATHS.ACS_EA },
];

/**
 * How long the app gets to request a mocked endpoint after the navigation.
 *
 * NOT the shared TIMEOUTS.API_RESPONSE (30s): measured here, two of these
 * tests legitimately take longer than that to issue the request — they load a
 * whole submission form, three workers deep, sometimes via the ScholarOne SSO
 * hop — and bounding them at 30s produced two new flakes on a suite that had
 * none. 60s clears the observed worst case while still halving the 150s the
 * unbounded wait used to cost per failure.
 */
const MOCKED_RESPONSE_TIMEOUT = 60_000;

/**
 * Loads `path` and returns the response the app made for `pattern`.
 *
 * Every test here mocks an endpoint and then needs the response back, so the
 * wait has to be armed BEFORE the navigation — that part was already right.
 * What was missing is a BOUND: `waitForResponse` with no timeout inherits the
 * 150s actionTimeout, i.e. the whole test budget.
 *
 * That matters because the thing most likely to go wrong is not the mock. If
 * the stored session is not valid, `page.goto` bounces to /app/login, the
 * submission form never renders, and so it never requests its config — there
 * is nothing to intercept. On 2026-11-12 that happened to all 18 of these
 * tests at once: each burned its full 150s and a 3-minute job took 34.5
 * minutes, every error reading "waiting for response …" with nothing pointing
 * at the session. Bounding the wait and naming the final URL turns that into a
 * fast, self-explaining failure.
 */
async function gotoAndCaptureResponse(
  page: Page,
  path: string,
  pattern: string,
): Promise<Response> {
  const pending = page
    .waitForResponse(pattern, { timeout: MOCKED_RESPONSE_TIMEOUT })
    .catch(() => null);

  await page.goto(path);
  const response = await pending;

  if (!response) {
    throw new Error(
      `The page never requested "${pattern}" within ${MOCKED_RESPONSE_TIMEOUT}ms. ` +
        `It ended on ${page.url()} — if that is a login page the stored session ` +
        'is not valid, so the submission form never rendered and there was ' +
        'nothing to intercept. Re-run setup-auth.',
    );
  }

  return response;
}

test.describe('API Mocking', () => {
  for (const journal of journals) {
    test(`journal config — controlled mock response for ${journal.id}`, async ({
      page,
    }) => {
      const mockData = journalConfigs[journal.id];

      await page.route(`**/publications/form/acs/${journal.id}`, (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(mockData),
        }),
      );

      const response = await gotoAndCaptureResponse(
        page,
        journal.path,
        `**/publications/form/acs/${journal.id}`,
      );

      const json = await response.json();
      expect(json.meta.journalId).toBe(journal.id);
      expect(json.pages).toBeDefined();
    });

    test(`journal config — empty manuscript type options for ${journal.id}`, async ({
      page,
    }) => {
      const base = journalConfigs[journal.id];
      const mockData = {
        ...base,
        pages: [
          {
            ...base.pages[0],
            fieldsets: [
              {
                ...base.pages[0].fieldsets[0],
                fields: [
                  {
                    ...base.pages[0].fieldsets[0].fields[0],
                    data: { options: [] },
                  },
                ],
              },
            ],
          },
        ],
      };

      await page.route(`**/publications/form/acs/${journal.id}`, (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(mockData),
        }),
      );

      const response = await gotoAndCaptureResponse(
        page,
        journal.path,
        `**/publications/form/acs/${journal.id}`,
      );

      const json = await response.json();
      expect(json.pages[0].fieldsets[0].fields[0].data.options).toEqual([]);
    });
  }

  test('session check — 401 expired session', async ({ page }) => {
    await page.route('**/issessionactive**', (route) =>
      route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ active: false }),
      }),
    );

    const response = await gotoAndCaptureResponse(
      page,
      JOURNAL_PATHS.ACS_EA,
      '**/issessionactive**',
    );

    expect(response.status()).toBe(401);
  });

  test('journal form — 500 server error', async ({ page }) => {
    await page.route('**/form/acs/**', (route) =>
      route.fulfill({ status: 500 }),
    );

    const response = await gotoAndCaptureResponse(
      page,
      JOURNAL_PATHS.ACS_EA,
      '**/form/acs/**',
    );

    expect(response.status()).toBe(500);
  });

  test('author types — 500 server error', async ({ page }) => {
    await page.route(`${URLTypes.JOURNAL}${API_EA_ID}`, (route) =>
      route.fulfill({ status: 500 }),
    );

    const response = await gotoAndCaptureResponse(
      page,
      JOURNAL_PATHS.ACS_EA,
      `${URLTypes.JOURNAL}${API_EA_ID}`,
    );

    expect(response.status()).toBe(500);
  });

  test.describe('submission error handling', () => {
    let context: ACSTestContext;

    test.beforeAll(async () => {
      context = initializeTestContext({
        specialIssuePattern: EA_SPECIAL_ISSUE_TITLE,
      });
    });

    test.beforeEach(async ({ pageManager }, testInfo) => {
      await setupTest(
        pageManager,
        testInfo,
        context,
        JOURNAL_PATHS.ACS_EA,
        'ACS EA',
      );
      // This test fills the whole submission form, and every field change
      // triggers a draft save that can 403 on an automated session. The
      // resulting toast is an aria-modal overlay that swallows the next click
      // — seen as `user-feedback--danger … intercepts pointer events` burning
      // a 150s timeout on the special-issue dropdown. Close it as it appears.
      await pageManager.home.dismissDraftSaveErrorWhenShown();
    });

    test.afterEach(async ({ page }, testInfo) => {
      await teardownTest(page, testInfo, context, JOURNAL_CODE.EA);
    });

    test('submission — 422 duplicate submission error', async ({
      pageManager,
    }) => {
      const config = ACS_EA_MANUSCRIPT_CONFIGS.find(
        (c) => c.type === ManuscriptTypeEnum.ARTICLE,
      )!;

      context.testBase = new ACSTestBase(
        '422 duplicate submission test',
        pageManager,
      );

      const manuscriptManager = pageManager.manuscriptManager;
      const manuscript = manuscriptManager[config.manuscriptKey];
      context.currentManuscript = manuscript;

      const page = pageManager.getPage();
      const modal = pageManager.modal;
      const fileUpload = manuscript.fileUpload;
      const manuscriptInfo = manuscript.manuscriptInfo;
      const authorInfo = manuscript.authorInfo;
      const detailsComments = manuscript.detailsComments;
      const termsAndConditions = manuscript.termsAndConditions;

      await pageManager.manuscriptManager.manuscriptType.waitForReady();
      await manuscriptManager.manuscriptType.selectManuscriptType(config.type);
      await manuscript.waitForApiResponse(API_AUTHOR_TYPES_URL);

      // Upload file-only (no extraction repopulation) — same as the real
      // submission specs. Extraction plays no part in the 422-mock assertion,
      // and repopulated author cards force the fragile extracted-card delete
      // path in setupAuthorInfo that hangs the test.
      await context.helper.performFileUploads(fileUpload, modal);

      await context.helper.setupManuscriptInfo({
        manuscriptInfo,
        journalType: JOURNAL_CODE.EA,
        manuscriptType: config.type,
        hasAbstract: config.hasAbstract,
        hasSectionSelection: config.hasSectionSelection,
        hasSpecialIssueSelection: config.hasSpecialIssueSelection,
        sectionSelection: context.sectionSelection!,
        specialIssueSelection: context.specialIssueSelection!,
      });

      await context.helper.fillManuscriptInfoRadioForm({
        manuscriptInfo,
        coverArtSubmission: config.hasCoverArt,
      });

      // Extraction pre-populates authors on upload and the co-author is left
      // without an email, tripping "All Authors must have an email address".
      // Clear them and build exactly one valid corresponding author — the same
      // proven setup the minimal submission specs use.
      await authorInfo.ensureCorrespondingAuthorOnly(MSC_AUTHORS);

      await context.helper.fillDetailsComments(
        detailsComments,
        config.detailsCommentsSet,
        config.fieldsToFill,
      );

      await context.helper.waitForUploadComplete();
      await manuscript.clickReviewSubmission();

      await termsAndConditions.checkAll();

      await page.waitForResponse(
        (res) =>
          res.url().includes('/Publications/draft/') &&
          res.status() >= 200 &&
          res.status() < 300,
        { timeout: TIMEOUTS.API_RESPONSE },
      );

      await context.helper.waitForAllExpectedCalls();

      const [response] = await Promise.all([
        // Bounded so a submit that never fires reports as this wait rather than
        // consuming the rest of the 150s test budget anonymously.
        // MOCKED_RESPONSE_TIMEOUT (60s), not the shared API_RESPONSE (30s):
        // 30s was measured too tight for this file on 2026-11-12 and introduced
        // two flakes. Not SUBMISSION_COMPLETE either — at 180s it sits ABOVE the
        // test timeout, so it could never fire.
        page.waitForResponse(
          (res) =>
            res.url().includes('api-platform-preprod') &&
            !res.url().includes('/draft/') &&
            !res.url().includes('/form/') &&
            res.request().method() === 'POST',
          { timeout: MOCKED_RESPONSE_TIMEOUT },
        ),
        (async () => {
          await page.route(
            (url) =>
              url.hostname.includes('api-platform-preprod') &&
              !url.href.includes('/draft/') &&
              !url.href.includes('/form/'),
            (route, request) => {
              if (request.method() === 'POST') {
                route.fulfill({
                  status: 422,
                  contentType: 'application/json',
                  body: JSON.stringify({
                    message: 'Duplicate submission detected',
                  }),
                });
              } else {
                route.continue();
              }
            },
          );
          await manuscript.clickSubmitManuscriptButton();
        })(),
      ]);

      expect(response.status()).toBe(422);
    });
  });
});
