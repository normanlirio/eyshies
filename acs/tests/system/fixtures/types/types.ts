import { Locator } from '@playwright/test';
import { ManuscriptConfig } from './interfaces';

export type Section = {
  name: string;
  element: Locator;
};

export type ManuscriptValidation = {
  manuscript: ManuscriptConfig;
  getSections: () => Section[];
};

export type AffiliationSearchQuery = {
  city: string;
  affiliate: string[];
};

export type AuthorProperties = {
  info: {
    firstName: string;
    lastName: string;
    email: string;
    role: string;
  };
};

export type Authors = AuthorProperties[];

export type FileUpload = {
  type: string;
  button: string;
  document: string;
};

export type FundingInfo = {
  funder: string;
  grantId: string;
  typeAheadItem: string;
};

export type RadioFormQuestion = {
  parentField: string;
  options: string[];
};

export type AuthorFieldMapping = {
  Email: string;
  'First or Given Name': string;
  'Last or Family Name': string;
};

export type Editors = {
  full: string;
  display: string;
};

export type ManuscriptKeywords = {
  title: string;
  author: string;
  authorEmail: string;
  correspondingAuthor: string;
  correspondingAuthorEmail: string;
  fundingInfo: FundingInfo[];
};

export type MscAuthor = {
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  isCorresponding: boolean;
  isSubmitting: boolean;
};

export type JournalData = {
  pages: Array<{
    fieldsets: Array<{ name: string; fields: any[] }>;
  }>;
};

export interface ManuscriptData {
  manuscriptType: string;
  title: string;
  originalTitle: string;
  timestamp: string;
  submissionDate: string;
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
}

export interface ManuscriptStorageData {
  [journal: string]: ManuscriptData[];
}
