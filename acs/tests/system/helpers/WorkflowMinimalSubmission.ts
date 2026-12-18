import { expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { ACSTestHelper } from './ACSTestHelper';
import { TIMEOUTS } from '@/system/constants/test-timeouts';
import { getAutomatedTimestamp } from '@/system/utils/helper';
import { API_AUTHOR_TYPES_URL } from '@/system/fixtures/journal-config/api-endpoints';
import { logger } from '@/system/utils/logger.instance';
import { SECTION_SELECTION } from '@/system/fixtures/section-testdata/manuscript-info';
import type PageManager from '@/system/utils/PageManager';
import type { WorkflowJournalConfig, WorkflowSlot } from '@/system/fixtures/journal-config/workflow-submission-config';

const PENDING_DIR = path.resolve(__dirname, '../fixtures/data/workflow-pending');

export async function submitWorkflowManuscript(
  pageManager: PageManager,
  journalCode: string,
  slot: WorkflowSlot,
  config: WorkflowJournalConfig,
): Promise<{ title: string }> {
  const helper = new ACSTestHelper(pageManager);
  // submissionTypeFromTitle() (workflow.helpers.ts) expects every title to end
  // in "- <ManuscriptType>" — matches ManuscriptTypeEnum's values (e.g.
  // 'Article') exactly, so it's usable as the suffix directly. Without it,
  // revision/resubmission-ingestion's submissionType check parses the wrong
  // segment once "- Revision test"/"- Resubmission test" is stripped back off.
  const title = `WF:${slot} - ACS_${journalCode.toUpperCase()} ${getAutomatedTimestamp()} - ${config.manuscriptType}`;

  await pageManager.home.navigateTo(config.journalPath);

  const { manuscriptManager, modal } = pageManager;
  const manuscript = (manuscriptManager as any)[config.manuscriptKey];

  await pageManager.manuscriptManager.manuscriptType.waitForReady();
  await manuscriptManager.manuscriptType.selectManuscriptType(config.manuscriptType);
  await manuscript.waitForApiResponse(API_AUTHOR_TYPES_URL);

  const { fileUpload, authorInfo, manuscriptInfo, detailsComments, termsAndConditions } = manuscript;

  // ACS Omega opens with a required "Article Publishing Charges"
  // acknowledgement, sitting between Manuscript Type and File Upload — so it is
  // ticked here, in form order, not at review time.
  if (config.hasArticlePublishingCharges) {
    await manuscript.articlePublishingCharges.acknowledge();
  }

  await helper.performFileUploads(fileUpload, modal);
  // Extraction doesn't reliably give every author a usable email — without this,
  // Review Submission bounces back with "All Authors must have an email address"
  // instead of advancing.
  await helper.setupAuthorInfo(authorInfo);
  await manuscriptInfo.fillManuscriptTitle(title);

  if (config.hasAbstract) {
    await manuscriptInfo.fillAbstract(
      `Workflow test submission for ${journalCode.toUpperCase()} ${slot} slot.`,
    );
  }

  if (config.hasSectionSelection) {
    await manuscriptInfo.selectSectionSelectionOption(config.sectionSelection ?? SECTION_SELECTION[0]);
  }

  if (config.hasCIF) {
    await helper.fillManuscriptInfoRadioForm({ manuscriptInfo, hasCIFDataCollection: true });
  }

  if (config.hasManuscriptInfoRadioForms) {
    await helper.fillManuscriptInfoRadioForm({
      manuscriptInfo,
      hasDataAvailability: true,
      hasCIFDataCollection: true,
      hasPrimaryResearchData: true,
    });
  }

  await helper.fillDetailsComments(detailsComments, config.detailsCommentsSet, config.fieldsToFill);
  await helper.waitForUploadComplete();

  await manuscript.clickReviewSubmission();
  await helper.submitManuscript(manuscript, termsAndConditions);

  await expect(manuscript.completeSubmissionForm).toBeVisible({
    timeout: TIMEOUTS.SUBMISSION_COMPLETE,
  });

  fs.mkdirSync(PENDING_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(PENDING_DIR, `${journalCode}-${slot}.json`),
    JSON.stringify({ title }),
  );

  logger.info(`[workflow-submissions] ${journalCode}/${slot}: "${title}"`);
  return { title };
}
