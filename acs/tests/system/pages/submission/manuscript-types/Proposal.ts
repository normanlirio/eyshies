import { Page } from '@playwright/test';
import AuthorInformation from '../sections/AuthorInformation';
import { FileUpload } from '../sections/FileUpload';
import { ManuscriptInfo } from '../sections/ManuscriptInfo';
import { DetailsComments } from '../sections/DetailsComments';
import { TermsAndConditions } from '../sections/TermsAndConditions';
import { BaseManuscript } from './BaseManuscript';
import { ManuscriptType } from '../ManuscriptType';
import { FundingInfo } from '../sections/FundingInfo';

export default class Proposal extends BaseManuscript {
  private _proposalRegistry?: Map<string, { class: any; instance?: any }>;

  constructor(page: Page) {
    super(page);
  }

  /**
   * Override to add Proposal-specific sections to the registry
   */
  protected get sectionRegistry() {
    if (!this._proposalRegistry) {
      this._proposalRegistry = new Map([
        ['manuscriptType', { class: ManuscriptType }],
        ['fileUpload', { class: FileUpload }],
        ['manuscriptInfo', { class: ManuscriptInfo }],
        ['authorInfo', { class: AuthorInformation }],
        ['fundingInfo', { class: FundingInfo }],
        ['detailsComments', { class: DetailsComments }],
        ['termsAndConditions', { class: TermsAndConditions }],
      ]);
    }
    return this._proposalRegistry;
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

  get detailsComments(): DetailsComments {
    return this.initializeSection<DetailsComments>('detailsComments');
  }

  get termsAndConditions(): TermsAndConditions {
    return this.initializeSection<TermsAndConditions>('termsAndConditions');
  }

  get fundingInfo(): FundingInfo {
    return this.initializeSection<FundingInfo>('fundingInfo');
  }

  /**
   * Reset all section instances
   */
  reset(): void {
    this.resetSections();
    this._proposalRegistry = undefined;
  }
}

export { Proposal };
