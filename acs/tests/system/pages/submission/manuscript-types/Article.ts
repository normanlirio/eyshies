import { Page } from '@playwright/test';
import BaseManuscript from './BaseManuscript';
import { ManuscriptType } from '../ManuscriptType';
import { FileUpload } from '../sections/FileUpload';
import { ManuscriptInfo } from '../sections/ManuscriptInfo';
import AuthorInformation from '../sections/AuthorInformation';
import { ReviewerSuggestions } from '../sections/ReviewerSuggestions';
import { EditorPreferences } from '../sections/EditorPreferences';
import { FundingInfo } from '../sections/FundingInfo';
import { DetailsComments } from '../sections/DetailsComments';
import { TermsAndConditions } from '../sections/TermsAndConditions';
import { ArticlePublishingCharges } from '../sections/ArticlePublishingCharges';
import { API_AUTHOR_TYPES_URL } from '@/system/fixtures/journal-config/api-endpoints';

export default class Article extends BaseManuscript {
  private _articleRegistry?: Map<string, { class: any; instance?: any }>;
  private static readonly ARTICLE_DEFAULTS = {
    name: 'Article',
  } as const;

  constructor(page: Page) {
    super(page);
  }

  /**
   * Override to add Article-specific sections to the registry
   */
  protected get sectionRegistry() {
    if (!this._articleRegistry) {
      this._articleRegistry = new Map([
        ['manuscriptType', { class: ManuscriptType }],

        // ACS Omega only — a required acknowledgement that sits between

        // Manuscript Type and File Upload. Registered for every type ACS

        // Omega offers; inert on journals whose form has no such fieldset.

        ['articlePublishingCharges', { class: ArticlePublishingCharges }],
        ['fileUpload', { class: FileUpload }],
        ['manuscriptInfo', { class: ManuscriptInfo }],
        ['authorInfo', { class: AuthorInformation }],
        ['reviewerSuggestions', { class: ReviewerSuggestions }],
        ['editorPreferences', { class: EditorPreferences }],
        ['fundingInfo', { class: FundingInfo }],
        ['detailsComments', { class: DetailsComments }],
        ['termsAndConditions', { class: TermsAndConditions }],
      ]);
    }
    return this._articleRegistry;
  }

  get manuscriptType(): ManuscriptType {
    return this.initializeSection<ManuscriptType>('manuscriptType');
  }

  get articlePublishingCharges(): ArticlePublishingCharges {
    return this.initializeSection<ArticlePublishingCharges>(
      'articlePublishingCharges',
    );
  }

  get fileUpload(): FileUpload {
    return this.initializeSection<FileUpload>('fileUpload');
  }

  get manuscriptInfo(): ManuscriptInfo {
    return this.initializeSection<ManuscriptInfo>('manuscriptInfo');
  }

  get authorInfo(): AuthorInformation {
    return this.initializeSection<AuthorInformation>('authorInfo');
  }

  get reviewerSuggestions(): ReviewerSuggestions {
    return this.initializeSection<ReviewerSuggestions>('reviewerSuggestions');
  }

  get editorPreferences(): EditorPreferences {
    return this.initializeSection<EditorPreferences>('editorPreferences');
  }

  get fundingInfo(): FundingInfo {
    return this.initializeSection<FundingInfo>('fundingInfo');
  }

  get detailsComments(): DetailsComments {
    return this.initializeSection<DetailsComments>('detailsComments');
  }

  get termsAndConditions(): TermsAndConditions {
    return this.initializeSection<TermsAndConditions>('termsAndConditions');
  }

  // High-level workflows
  async createDraftArticle(options?: {
    manuscriptTitle?: string;
    authorName?: string;
    authorRole?: string;
  }) {
    const {
      manuscriptTitle = BaseManuscript.BASE_DEFAULTS.titlePrefix,
      authorName = BaseManuscript.BASE_DEFAULTS.authorName,
      authorRole = BaseManuscript.BASE_DEFAULTS.authorRole,
    } = options ?? {};
    this.logger.action('Creating draft manuscript submission');
    await this.waitForApiResponse(API_AUTHOR_TYPES_URL);
    await this.manuscriptInfo.fillManuscriptTitle(manuscriptTitle);
    await this.authorInfo.clickAuthorInfoDeleteBtn();
    await this.authorInfo.clickAddMeAsAuthorBtn();
    await this.authorInfo.clickAuthorRole({
      authorName: authorName,
      role: authorRole,
    });
    await this.authorInfo.clickActionButton();
    await this.clickSaveSubmissionButton();
    this.logger.info('Successful creation. Returning home..');
    await this.returnHome();
  }

  /**
   * Reset all section instances
   */
  reset(): void {
    this.resetSections();
    this._articleRegistry = undefined;
  }
}

export { Article };
