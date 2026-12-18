import { Page } from '@playwright/test';
import AuthorInformation from '../sections/AuthorInformation';
import { FileUpload } from '../sections/FileUpload';
import { ManuscriptInfo } from '../sections/ManuscriptInfo';
import { ReviewerSuggestions } from '../sections/ReviewerSuggestions';
import { EditorPreferences } from '../sections/EditorPreferences';
import { FundingInfo } from '../sections/FundingInfo';
import { DetailsComments } from '../sections/DetailsComments';
import { TermsAndConditions } from '../sections/TermsAndConditions';
import { BaseManuscript } from './BaseManuscript';
import { ManuscriptType } from '../ManuscriptType';

export default class SpecialIssuePreface extends BaseManuscript {
  private _specialIssuePrefaceRegistry?: Map<string, { class: any; instance?: any }>;

  constructor(page: Page) {
    super(page);
  }

  /**
   * Override to add SpecialIssuePreface-specific sections to the registry
   */
  protected get sectionRegistry() {
    if (!this._specialIssuePrefaceRegistry) {
      this._specialIssuePrefaceRegistry = new Map([
        ['manuscriptType', { class: ManuscriptType }],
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
    return this._specialIssuePrefaceRegistry;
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

  /**
   * Reset all section instances
   */
  reset(): void {
    this.resetSections();
    this._specialIssuePrefaceRegistry = undefined;
  }
}

export { SpecialIssuePreface };