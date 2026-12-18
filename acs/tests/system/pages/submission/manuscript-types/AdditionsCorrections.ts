import { Page } from '@playwright/test';
import AuthorInformation from '../sections/AuthorInformation';
import { FileUpload } from '../sections/FileUpload';
import { ManuscriptInfo } from '../sections/ManuscriptInfo';
import { FundingInfo } from '../sections/FundingInfo';
import { DetailsComments } from '../sections/DetailsComments';
import { TermsAndConditions } from '../sections/TermsAndConditions';
import { ArticlePublishingCharges } from '../sections/ArticlePublishingCharges';
import { BaseManuscript } from './BaseManuscript';
import { ManuscriptType } from '../ManuscriptType';

export default class AdditionsCorrections extends BaseManuscript {
  private _additionsCorrectionsRegistry?: Map<string, { class: any; instance?: any }>;

  constructor(page: Page) {
    super(page);
  }

  /**
   * Override to add AdditionsCorrections-specific sections to the registry
   */
  protected get sectionRegistry() {
    if (!this._additionsCorrectionsRegistry) {
      this._additionsCorrectionsRegistry = new Map([
        ['manuscriptType', { class: ManuscriptType }],

        // ACS Omega only — a required acknowledgement that sits between

        // Manuscript Type and File Upload. Registered for every type ACS

        // Omega offers; inert on journals whose form has no such fieldset.

        ['articlePublishingCharges', { class: ArticlePublishingCharges }],
        ['fileUpload', { class: FileUpload }],
        ['manuscriptInfo', { class: ManuscriptInfo }],
        ['authorInfo', { class: AuthorInformation }],
        ['fundingInfo', { class: FundingInfo }],
        ['detailsComments', { class: DetailsComments }],
        ['termsAndConditions', { class: TermsAndConditions }],
      ]);
    }
    return this._additionsCorrectionsRegistry;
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
    this._additionsCorrectionsRegistry = undefined;
  }
}

export { AdditionsCorrections };
