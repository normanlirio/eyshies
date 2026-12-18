import {
  AuthorFieldMapping,
  Editors,
  FileUpload,
  FundingInfo,
  RadioFormQuestion,
} from '@/system/fixtures/types/types';
import { ManuscriptTestConfig } from '@/system/fixtures/types/interfaces';
// FILEUPLOAD_BUTTONS and MANUSCRIPT_KEYWORDS are shared test fixtures used
// across all journals — acs-es is the canonical source since ES was added first.
import {
  FILEUPLOAD_BUTTONS,
  MANUSCRIPT_KEYWORDS,
} from '@/system/fixtures/specfile-testdata/acs-es';
import { logger } from '@/system/utils/logger.instance';
import {
  getAutomatedTimestamp,
  getTodayFormatted,
} from '@/system/utils/helper';
import { JOURNAL_TITLES } from '@/system/fixtures/config/journal-titles';
import {
  COMMUNICATION_MANUSCRIPT_INFO,
  SECTION_SELECTION,
  SPECIAL_ISSUE_SELECTION_OPTIONS,
} from '@/system/fixtures/section-testdata/manuscript-info';
import { DETAILS_QUESTIONS } from '@/system/fixtures/section-testdata/details-comments';
import { ModalActions } from '../fixtures/types/enums';
import { TIMEOUTS } from '@/system/constants/test-timeouts';
import { TestHelper } from './TestHelper';
import {
  ingestion_account,
  isReviewerAccount,
} from '../fixtures/config/test-config';
import { PageManagerInterface } from '../fixtures/types/interfaces';

export class ACSTestHelper extends TestHelper {
  private readonly fileCache = new Map<string, FileUpload>();

  constructor(pageManager: PageManagerInterface) {
    super('ACSTestHelper', pageManager);
  }

  async performFileUploads(
    fileUpload: any,
    modal: any,
    repopulate: boolean = false,
  ): Promise<{
    manuscriptFile: FileUpload;
    coverLetter: FileUpload;
  }> {
    const manuscriptFile = this.getFileUpload('manuscriptFile');
    const coverLetter = this.getFileUpload('coverLetter');

    await fileUpload.uploadManuscript(
      manuscriptFile.document,
      manuscriptFile.button,
    );

    if (!repopulate) {
      const modalShown = await modal.clickJustUploadBtnIfPresent();
      if (modalShown) {
        await modal.clickActionButton(ModalActions.CONTINUE);
      }
    }
    await fileUpload.waitForVisibility(fileUpload.loaderAnimation, false);

    // A FRESH submission asks for a Cover Letter. A REVISION or RESUBMISSION
    // renders no Cover Letter field at all — the editor's decision takes its
    // place as a required "Response to Reviewers" upload. Uploading the cover
    // letter there waits the full 150s on a control that will never exist,
    // which is what broke workflow-revision-submissions and
    // workflow-resubmissions (CI run 39900666781, 2026-10-23: JA timed out in
    // `waitForEvent('filechooser')`, and because the block is serial that one
    // journal's burn was reported as "8 of 8 journal(s) failed").
    //
    // Both fields are required, so this picks whichever the form actually
    // shows rather than skipping the upload.
    const secondDocument = (await fileUpload.hasUploadField(coverLetter.button))
      ? coverLetter
      : this.getFileUpload('responseToReviewers');

    await fileUpload.uploadCoverLetter(
      secondDocument.document,
      secondDocument.button,
    );

    // `coverLetter` is kept in the return shape for existing callers; on a
    // revision/resubmission the document actually uploaded is secondDocument.
    return { manuscriptFile, coverLetter: secondDocument };
  }

  private getFileUpload(type: string): FileUpload {
    if (!this.fileCache.has(type)) {
      const file = FILEUPLOAD_BUTTONS.find((item) => item.type === type);
      if (!file) {
        throw new Error(
          `File upload configuration not found for type: ${type}`,
        );
      }
      this.fileCache.set(type, file);
    }
    return this.fileCache.get(type)!;
  }

  async setupAuthorInfo(authorInfo: any): Promise<{
    correspondingAuthor: string;
  }> {
    const correspondingAuthor =
      MANUSCRIPT_KEYWORDS.correspondingAuthor as string;
    await authorInfo.addAuthors();
    return { correspondingAuthor };
  }

  async setupManuscriptInfo({
    manuscriptInfo,
    journalType,
    manuscriptType,
    hasAbstract = false,
    hasSectionSelection = false,
    hasSpecialIssueSelection = true,
    sectionSelection = SECTION_SELECTION[0],
    specialIssueSelection = SPECIAL_ISSUE_SELECTION_OPTIONS[0],
  }: {
    manuscriptInfo: any;
    journalType: string;
    manuscriptType: string;
    hasAbstract?: boolean;
    hasSectionSelection?: boolean;
    hasSpecialIssueSelection?: boolean;
    sectionSelection?: string;
    specialIssueSelection?: string;
  }): Promise<{
    title: string;
    originalTitle: string;
    timestamp: string;
    abstract?: string;
  }> {
    const timestamp = getAutomatedTimestamp();
    const originalTitle = `Test Ingestion - ${journalType} ${timestamp}`;
    const title = `${originalTitle} - ${manuscriptType}`;
    logger.warn(`Title before filling field ${title}`);
    await manuscriptInfo.fillManuscriptTitle(title);

    let abstract: string | undefined;
    if (hasAbstract && manuscriptInfo.abstract) {
      abstract = `Abstract for ${title}. This is a test abstract with sufficient content to meet requirements.`;
      await manuscriptInfo.fillAbstract(abstract);
    }

    if (hasSectionSelection) {
      await manuscriptInfo.selectSectionSelectionOption(sectionSelection!);
    }

    if (hasSpecialIssueSelection) {
      await manuscriptInfo.selectSpecialIssueSectionOption(
        specialIssueSelection!,
      );
    }

    return { title, originalTitle, timestamp, abstract };
  }

  /**
   * Minimal-submission entry step: manuscript info first, then a "file only"
   * upload.
   *
   * Order matters — the title must exist BEFORE the upload, so the upload raises
   * the override-vs-file-only modal and performFileUploads can decline the
   * extractor. Kept in one place so no spec can re-order it.
   */
  async setupMinimalManuscript({
    manuscriptInfo,
    fileUpload,
    modal,
    ...manuscriptInfoParams
  }: {
    manuscriptInfo: any;
    fileUpload: any;
    modal: any;
    journalType: string;
    manuscriptType: string;
    hasAbstract?: boolean;
    hasSectionSelection?: boolean;
    hasSpecialIssueSelection?: boolean;
    sectionSelection?: string;
    specialIssueSelection?: string;
  }): Promise<{
    title: string;
    originalTitle: string;
    timestamp: string;
    abstract?: string;
  }> {
    const info = await this.setupManuscriptInfo({
      manuscriptInfo,
      ...manuscriptInfoParams,
    });
    await this.performFileUploads(fileUpload, modal);
    return info;
  }

  async fillManuscriptInfoRadioForm({
    manuscriptInfo,
    hasDataAvailability = false,
    hasCIFDataCollection = false,
    hasPrimaryResearchData = false,
    coverArtSubmission = false,
    radioFormSet = COMMUNICATION_MANUSCRIPT_INFO,
  }: {
    manuscriptInfo: any;
    hasDataAvailability?: boolean;
    hasCIFDataCollection?: boolean;
    hasPrimaryResearchData?: boolean;
    coverArtSubmission?: boolean;
    radioFormSet?: RadioFormQuestion[];
  }): Promise<void> {
    const radioFields = [
      // Must exactly match the parentField in the radioFormSet
      // (COMMUNICATION_MANUSCRIPT_INFO) — the lookup below is an equality check,
      // and this was 'Data Availability' while the set defines it as
      // 'Data Availability Statement', so the Data Availability radio was never
      // clicked and Review showed "When will you provide this statement?
      // (None Selected)".
      { parentField: 'Data Availability Statement', optionIndex: 0, enabled: hasDataAvailability },
      { parentField: 'CIF Data Collection', optionIndex: 1, enabled: hasCIFDataCollection },
      { parentField: 'Primary Research Data', optionIndex: 2, enabled: hasPrimaryResearchData },
      { parentField: 'Cover Art Submission', optionIndex: 2, enabled: coverArtSubmission },
    ];

    for (const { parentField, optionIndex, enabled } of radioFields) {
      if (!enabled) continue;
      const item = radioFormSet.find((q) => q.parentField === parentField);
      if (item) {
        await manuscriptInfo.clickRadioOption(item.parentField, item.options[optionIndex]);
      }
    }
  }

  getFundingInfoData() {
    return MANUSCRIPT_KEYWORDS.fundingInfo.map((info, index) => ({
      index,
      funder: info.funder,
      grantId: info.grantId,
    }));
  }

  async addFunders(fundingInfo: any, hasFunders: boolean): Promise<void> {
    const funders = MANUSCRIPT_KEYWORDS.fundingInfo;
    if (!hasFunders) return;
    const page = this.pageManager.getPage();
    for (const [index, item] of funders.entries()) {
      await fundingInfo.fillFunder(index, item.funder);
      await fundingInfo.selectFromTypeahead(item.typeAheadItem);
      await fundingInfo.fillGrantID(index, item.grantId);
      if (index < funders.length - 1) {
        await fundingInfo.clickAddFunderButton();
      }
      await page.waitForTimeout(1000);
    }
  }

  async fillDetailsComments(
    detailsComments: any,
    detailsCommentsSet: any,
    fieldsToFill: ManuscriptTestConfig['fieldsToFill'],
  ): Promise<{
    filledFields: string[];
    skippedFields: string[];
  }> {
    logger.info('fieldsToFill:', fieldsToFill);
    const fields = detailsComments.retrieveQuestionFields(detailsCommentsSet);
    const filledFields: string[] = [];
    const skippedFields: string[] = [];

    const fieldMap = {
      openAccessMandates: DETAILS_QUESTIONS.OPEN_ACCESS_MANDATES,
      openAccessChargePayment: DETAILS_QUESTIONS.CHARGE_PAYMENT,
      previousSubmission: DETAILS_QUESTIONS.PREVIOUS_SUBMISSION,
      previousSubmissionDetails: DETAILS_QUESTIONS.PREVIOUS_SUBMISSION_DETAILS,
      conflictOfInterest: DETAILS_QUESTIONS.CONFLICT_OF_INTEREST,
      natureOfCompetingInterest: DETAILS_QUESTIONS.NATURE_OF_COMPETING_INTEREST,
    };

    for (const [key, shouldFill] of Object.entries(fieldsToFill)) {
      if (!shouldFill) continue;

      const fieldName = fieldMap[key as keyof typeof fieldMap];
      const field = fields[fieldName];

      if (!field) {
        logger.info(`Field '${fieldName}' not found in details comments`);
        skippedFields.push(fieldName);
        continue;
      }

      if (
        key === 'previousSubmissionDetails' ||
        key === 'natureOfCompetingInterest'
      ) {
        const parentField =
          key === 'natureOfCompetingInterest' ? field.parentField : undefined;
        await detailsComments.fillSubmissionDetails(
          field.options[0],
          parentField,
        );
      } else {
        await detailsComments.clickRadioOption(
          field.parentField,
          field.options[0],
        );
      }

      filledFields.push(fieldName);
    }

    return { filledFields, skippedFields };
  }

  async waitForUploadComplete() {
    const selector = this.pageManager
      .getPage()
      .locator('.validation')
      .filter({ hasText: 'Please wait for upload to complete.' })
      .first();

    // waitFor({state: 'detached'}) resolves immediately if the message never
    // attached yet, so confirm it actually showed up first - otherwise this
    // can report "done" while the cover letter upload is still in progress,
    // racing the click on Review Submission.
    await selector
      .waitFor({ state: 'attached', timeout: TIMEOUTS.ELEMENT_VISIBLE })
      .catch(() => {});
    await selector.waitFor({
      state: 'detached',
      timeout: TIMEOUTS.FILE_UPLOAD_PROGRESS,
    });
  }

  async submitManuscript(manuscript: any, termsAndConditions: any) {
    await termsAndConditions.checkAll();

    await this.pageManager
      .getPage()
      .waitForResponse(
        (response: any) =>
          response.url().includes('/Publications/draft/') &&
          response.status() >= 200 &&
          response.status() < 300,
        { timeout: TIMEOUTS.DRAFT_API },
      );

    await this.waitForAllExpectedCalls();

    await manuscript.clickSubmitManuscriptButton();
  }

  async saveManuscriptData(
    journalCode: string,
    manuscriptType: string,
    title: string,
    originalTitle: string,
    timestamp: string,
    additionalData?: {
      authors?: Array<{
        email: string;
        firstName: string;
        lastName: string;
        fullName: string;
        isCorresponding?: boolean;
        isSubmitting?: boolean;
      }> | null;
      reviewers?: Array<{
        email: string;
        firstName: string;
        lastName: string;
        fullName: string;
      }> | null;
      preferredEditors?: Array<{
        full: string;
        display: string;
      }> | null;
      nonPreferredEditors?: Array<{
        full: string;
        display: string;
      }> | null;
      funders?: Array<FundingInfo> | null;
    },
  ): Promise<void> {
    if (isReviewerAccount(ingestion_account.acsID)) {
      return;
    }

    await this.manuscriptStorage.saveManuscript(journalCode, {
      manuscriptType,
      title,
      originalTitle,
      timestamp,
      ...additionalData,
    });

    logger.warn(
      `Saved manuscript data for ${ingestion_account.acsID}/${journalCode}/${manuscriptType}`,
    );
  }

  async getStoredManuscripts(journalCode: string) {
    return this.manuscriptStorage.getManuscripts(journalCode);
  }

  async getStoredManuscript(journalCode: string, manuscriptType: string) {
    return this.manuscriptStorage.findManuscript(journalCode, manuscriptType);
  }

  async waitForAllExpectedCalls(): Promise<void> {
    const page = this.pageManager.getPage();

    try {
      const promises = [
        page
          .waitForResponse(
            (response: any) => response.url().includes('/Publications/draft/'),
            { timeout: TIMEOUTS.DEFAULT },
          )
          .catch((err: any) => {
            logger.debug(`Draft API call not found within timeout ${err.message}`);
            return null;
          }),

        page
          .waitForResponse(
            (response: any) =>
              response.url().includes('google-analytics.com/g/collect'),
            { timeout: TIMEOUTS.ANALYTICS },
          )
          .catch(() => {
            logger.debug('Analytics call not found (optional)');
            return null;
          }),
      ];

      await Promise.race([
        Promise.all(promises),
        page.waitForTimeout(TIMEOUTS.INITIAL_WAIT).then(() => {
          logger.debug('Initial wait completed, proceeding');
          return [];
        }),
      ]);

      await page.waitForTimeout(TIMEOUTS.DOM_UPDATE);
    } catch (error: any) {
      logger.warn(`Error waiting for expected calls: ${error.message}`);
    }
  }

  async fillReviewerSuggestions(
    reviewerSuggestions: any,
    reviewers: {
      email: string;
      firstName: string;
      lastName: string;
      fullName: string;
    }[],
  ): Promise<void> {
    const page = this.pageManager.getPage();
    for (const reviewer of reviewers) {
      logger.action(`Filling reviewer suggestions for: ${reviewer.fullName}`);
      const fieldMappings: AuthorFieldMapping = {
        Email: reviewer.email,
        'First or Given Name': reviewer.firstName,
        'Last or Family Name': reviewer.lastName,
      };
      await reviewerSuggestions.addReviewer(true, fieldMappings);
      await page.waitForTimeout(1500);
    }
  }

  async selectPreferredEditors(
    editorPreferences: any,
    preferredEditors: Editors[],
    preferred: boolean = true,
  ): Promise<void> {
    await editorPreferences.selectEditors(preferredEditors, preferred);
  }

  async fillReviewersAndEditors(
    manuscript: any,
    reviewers: {
      email: string;
      firstName: string;
      lastName: string;
      fullName: string;
    }[],
    preferredEditors: Editors[],
    options: { hasReviewers?: boolean; hasEditors?: boolean } = {},
  ): Promise<void> {
    const { hasReviewers = false, hasEditors = false } = options;

    if (hasReviewers) {
      await this.fillReviewerSuggestions(
        manuscript.reviewerSuggestions,
        reviewers,
      );
    }

    if (hasEditors) {
      await this.selectPreferredEditors(
        manuscript.editorPreferences,
        preferredEditors,
      );
    }
  }

  getExpectedSubmissionDetails(manuscript: any, title: string) {
    return {
      title,
      journal: JOURNAL_TITLES.ACS_ES,
      date: getTodayFormatted(),
      correspondingAuthor: `${MANUSCRIPT_KEYWORDS.correspondingAuthor} (Corresponding Author)`,
      authorName: manuscript.authorName,
    };
  }

  async getSubmissionFormData(manuscript: any) {
    const textContents = await manuscript.getFormItemTexts();
    textContents.pop();

    return {
      textContents,
      formElement: manuscript.completeSubmissionForm,
    };
  }
}
