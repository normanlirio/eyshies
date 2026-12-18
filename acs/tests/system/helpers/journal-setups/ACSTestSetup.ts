import { Page, TestInfo } from '@playwright/test';
import { ACSTestHelper } from '@/system/helpers/ACSTestHelper';
import { ACSTestBase } from '@/system/helpers/ACSTestBase';
import * as fs from 'fs';
import * as path from 'path';

import { logger } from '@/system/utils/logger.instance';
import { TestStatus } from '@/system/fixtures/types/enums';
import { createIngestionTestData } from '@/system/utils/helper';
import {
  SECTION_SELECTION,
  SPECIAL_ISSUE_SELECTION_OPTIONS,
} from '@/system/fixtures/section-testdata/manuscript-info';
import PageManager from '@/system/utils/PageManager';
import { TestHelper } from '../TestHelper';
import * as formData from '@/system/fixtures/data/journal-forms-api.json';

export interface ACSTestContext {
  helper: ACSTestHelper;
  testHelper: TestHelper;
  testBase: ACSTestBase;
  reviewers: ReturnType<typeof createIngestionTestData>['reviewers'];
  preferredEditors: ReturnType<
    typeof createIngestionTestData
  >['preferredEditors'];
  nonPreferredEditors: ReturnType<
    typeof createIngestionTestData
  >['nonPreferredEditors'];
  capturedNetworkData: any[];
  currentManuscript: any;
  capturedRequestPayload: string | null;
  payloadCapturePromise?: Promise<string | null>;
  extractionCapturePromise?: Promise<void>;
  specialIssueSelection?: string;
  sectionSelection?: string;
}

interface InitializeOptions {
  specialIssuePattern?: string;
  sectionPattern?: string;
  journal?: string;
}

export function initializeTestContext(
  options: InitializeOptions = {},
): ACSTestContext {
  const { reviewers, preferredEditors, nonPreferredEditors } = createIngestionTestData('', []);
  const {
    specialIssuePattern = '60th Anniversary',
    sectionPattern = ' Biogeochemical',
    journal,
  } = options;

  const acs = formData[journal as keyof typeof formData];

  const findFieldOptions = (fieldKey: string) => {
    const field = acs?.pages
      ?.find((p) => p.key === 'information')
      ?.fieldsets?.find((f) => f.key === 'manuscript_information')
      ?.fields?.find((f) => f.key === fieldKey);
    return field?.data?.options?.map((opt) => opt.label);
  };

  const sectionOptions = findFieldOptions('section') ?? SECTION_SELECTION;
  const specialIssueOptions =
    findFieldOptions('special_issue') ?? SPECIAL_ISSUE_SELECTION_OPTIONS;

  return {
    helper: null as any,
    testHelper: null as any,
    testBase: null as any,
    reviewers,
    preferredEditors,
    nonPreferredEditors,
    capturedNetworkData: [],
    currentManuscript: null,
    capturedRequestPayload: null,
    specialIssueSelection: specialIssueOptions.find((opt) =>
      opt.includes(specialIssuePattern),
    ),
    sectionSelection: sectionOptions.find((opt) =>
      opt.includes(sectionPattern),
    ),
  };
}

export async function setupTest(
  pageManager: PageManager,
  testInfo: TestInfo,
  context: ACSTestContext,
  journalPath: string,
  journalName: string,
): Promise<void> {
  context.testBase = new ACSTestBase(testInfo.title, pageManager);
  context.helper = new ACSTestHelper(pageManager);
  context.testHelper = new TestHelper('setupTest', pageManager);

  try {
    await context.testBase.measureStep(`Navigate to ${journalName}`, () =>
      pageManager.home.navigateTo(journalPath),
    );
  } catch (error) {
    if (error instanceof Error && error.message === 'AZURE_403_FORBIDDEN') {
      logger.warn(`Test skipped: Azure Gateway returned 403 on ${journalPath}`);
      testInfo.skip(true, 'Azure Application Gateway returned 403 Forbidden');
    }
    throw error;
  }

  const journalId = journalPath.match(/journal=([^&]+)/)?.[1];
  if (journalId) {
    await saveJournalConfig(context.testHelper, journalId);
  }

  logger.info(`Starting test: ${testInfo.title}`);
}

async function saveJournalConfig(
  testHelper: TestHelper,
  journalId: string,
): Promise<void> {
  try {
    const data = await testHelper.getJournalInfo(journalId);
    const outputDir = path.join(__dirname, '../../fixtures/journal-configs');

    fs.mkdirSync(outputDir, { recursive: true });
    fs.writeFileSync(
      path.join(outputDir, `${journalId}.json`),
      JSON.stringify(data, null, 2),
    );

    logger.info(`✓ Saved ${journalId} configuration`);
  } catch (error) {
    logger.warn(`Failed to save journal config for ${journalId}:`, error);
  }
}

export async function teardownTest(
  page: Page,
  testInfo: TestInfo,
  context: ACSTestContext,
  journalCode: string,
): Promise<void> {
  if (testInfo.status !== TestStatus.PASSED) {
    await captureFailureData(page, testInfo, context, journalCode);
  } else {
    logger.debug('Test passed - network captures not saved');
  }

  resetContext(context);
}

async function captureFailureData(
  page: Page,
  testInfo: TestInfo,
  context: ACSTestContext,
  journalCode: string,
): Promise<void> {
  // Best-effort: on CI the page/context is often already closed by the time this
  // teardown runs, so page.screenshot() throws "Target page, context or browser
  // has been closed" — that secondary throw masked the real test failure. Never
  // let capture failures escape this helper.
  if (!page.isClosed()) {
    try {
      const screenshot = await page.screenshot({ fullPage: true, timeout: 15000 });
      await testInfo.attach('failure-screenshot', {
        body: screenshot,
        contentType: 'image/png',
      });
    } catch (err) {
      logger.warn(`Could not capture failure screenshot: ${String(err)}`);
    }
  }

  const failureContext = {
    testName: testInfo.title,
    status: testInfo.status,
    errors: testInfo.errors,
    duration: testInfo.duration,
  };

  await testInfo.attach('failure-context', {
    body: JSON.stringify(failureContext, null, 2),
    contentType: 'application/json',
  });

  logger.error('Test failed', failureContext);

  if (context.capturedNetworkData.length > 0) {
    logger.info('Saving network captures for debugging');
    try {
      await context.currentManuscript?.saveConsolidatedNetworkCapture(
        testInfo.title,
        journalCode,
        context.capturedNetworkData,
        context.capturedRequestPayload,
      );
    } catch (error) {
      logger.error(`Failed to save network capture: ${error}`);
    }
  }
}

function resetContext(context: ACSTestContext): void {
  context.capturedNetworkData = [];
  context.currentManuscript = null;
  context.capturedRequestPayload = null;
  context.payloadCapturePromise = undefined;
}

export async function startNetworkCapture(
  manuscript: any,
  context: ACSTestContext,
): Promise<void> {
  context.currentManuscript = manuscript;
  await manuscript.startNetworkCapture();
}

export async function stopNetworkCapture(
  manuscript: any,
  context: ACSTestContext,
): Promise<void> {
  context.capturedNetworkData = await manuscript.stopNetworkCapture();
  logger.info(
    `Captured ${context.capturedNetworkData.length} network requests`,
  );
}

export function startPayloadCapture(
  manuscript: any,
  context: ACSTestContext,
): void {
  context.payloadCapturePromise = manuscript.attachRequestPayload();
}

/**
 * Begin listening for the AI data-extraction call (extractV2). Call this
 * BEFORE the file-upload step, then await captureExtractionPayload() after it
 * to flush the request/response (HTTP code) attachment into the report.
 */
export function startExtractionCapture(
  manuscript: any,
  context: ACSTestContext,
): void {
  context.extractionCapturePromise = manuscript.attachExtractionPayload();
}

export async function captureExtractionPayload(
  manuscript: any,
  context: ACSTestContext,
): Promise<void> {
  await (context.extractionCapturePromise ??
    manuscript.attachExtractionPayload());
  context.extractionCapturePromise = undefined;
}

export async function captureRequestPayload(
  manuscript: any,
  context: ACSTestContext,
): Promise<void> {
  context.capturedRequestPayload = context.payloadCapturePromise
    ? await context.payloadCapturePromise
    : await manuscript.attachRequestPayload();
  context.payloadCapturePromise = undefined;
  if (context.capturedRequestPayload) {
    logger.info('Request payload captured');
  }
}
