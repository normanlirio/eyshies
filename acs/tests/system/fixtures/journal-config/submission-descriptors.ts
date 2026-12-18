/**
 * Per-journal submission descriptors. Every journal runs the same full/minimal
 * flow; only these values differ. Shared bodies live in
 * `helpers/journal-setups/submission-spec-factory.ts`.
 *
 * To onboard a journal: add a `<code>-config.ts`, a `specfile-testdata` module,
 * an editors loader, then one descriptor below — never a new spec file.
 */
import { ManuscriptTestConfig } from '@/system/fixtures/types/interfaces';
import { Editor } from '@/system/fixtures/types/editors';
import {
  FundingInfo,
  ManuscriptKeywords,
  MscAuthor,
  RadioFormQuestion,
} from '@/system/fixtures/types/types';
import {
  JOURNAL_CODE,
  JOURNAL_TITLES,
} from '@/system/fixtures/config/journal-titles';
import { JOURNAL_PATHS } from '@/system/fixtures/journal-config/journal-configs';
import {
  API_AM_ID,
  API_ES_ID,
  API_JA_ID,
  API_JF_ID,
  API_JO_ID,
  API_OL_ID,
  API_SE_ID,
} from '@/system/fixtures/journal-config/api-endpoints';
import {
  COMMUNICATION_MANUSCRIPT_INFO,
  EA_SPECIAL_ISSUE_TITLE,
} from '@/system/fixtures/section-testdata/manuscript-info';
import {
  getAMEditors,
  getEditors,
  getEAEditors,
  getJAEditors,
  getJFEditors,
  getJOEditors,
  getOLEditors,
  getSEEditors,
} from '@/system/fixtures/loaders/editors-api-loader';

import { ACS_AM_MANUSCRIPT_CONFIGS } from '@/system/fixtures/journal-config/am-config';
import { ACS_ES_MANUSCRIPT_CONFIGS } from '@/system/fixtures/journal-config/es-config';
import { ACS_JA_MANUSCRIPT_CONFIGS } from '@/system/fixtures/journal-config/ja-config';
import { ACS_JF_MANUSCRIPT_CONFIGS } from '@/system/fixtures/journal-config/jf-config';
import { ACS_JO_MANUSCRIPT_CONFIGS } from '@/system/fixtures/journal-config/jo-config';
import { ACS_OL_MANUSCRIPT_CONFIGS } from '@/system/fixtures/journal-config/ol-config';
import { ACS_SE_MANUSCRIPT_CONFIGS } from '@/system/fixtures/journal-config/se-config';
import { ACS_EA_MANUSCRIPT_CONFIGS } from '@/system/fixtures/journal-config/ea-config';

import * as amData from '@/system/fixtures/specfile-testdata/acs-am';
import * as esData from '@/system/fixtures/specfile-testdata/acs-es';
import * as jaData from '@/system/fixtures/specfile-testdata/acs-ja';
import * as jfData from '@/system/fixtures/specfile-testdata/acs-jf';
import * as joData from '@/system/fixtures/specfile-testdata/acs-jo';
import * as olData from '@/system/fixtures/specfile-testdata/acs-ol';
import * as seData from '@/system/fixtures/specfile-testdata/acs-se';

/** The one genuinely per-journal branch: which manuscript-info radio form to fill. */
export type RadioFormSpec =
  /** Reads `config.hasCoverArt` (AM, ES, JF, SE, EA). */
  | { kind: 'coverArt' }
  /** Reads `config.hasCIF` (JA). */
  | { kind: 'cif' }
  /** Reads `config.hasManuscriptInfoRadioForms` (JO, OL). OL passes a custom form set. */
  | { kind: 'dataAvailability'; radioFormSet?: RadioFormQuestion[] };

/** The test-data a spec needs, as exported by each `specfile-testdata/acs-*` module. */
export interface JournalTestData {
  MANUSCRIPT_KEYWORDS: ManuscriptKeywords;
  MSC_AUTHORS: MscAuthor[];
  MSC_FUNDING_INFO: Array<Pick<FundingInfo, 'funder'>>;
}

export interface JournalSubmissionDescriptor {
  /** JOURNAL_CODE value, e.g. `JOURNAL_CODE.AM`. */
  code: string;
  /** Human label used in test titles and navigation, e.g. `'ACS AM'`. */
  label: string;
  /** Submission URL, e.g. `JOURNAL_PATHS.ACS_AM`. */
  path: string;
  /** Expected journal title on the review screen, e.g. `JOURNAL_TITLES.ACS_AM`. */
  title: string;
  /** API journal id passed to `initializeTestContext`; omitted for EA. */
  apiJournalId?: string;
  configs: ManuscriptTestConfig[];
  loadEditors: () => Editor[];
  testData: JournalTestData;
  /** Section / special-issue option patterns; omit to use the context defaults. */
  specialIssuePattern?: string;
  sectionPattern?: string;
  radioForm: RadioFormSpec;
}

export const AM_SUBMISSION: JournalSubmissionDescriptor = {
  code: JOURNAL_CODE.AM,
  label: 'ACS AM',
  path: JOURNAL_PATHS.ACS_AM,
  title: JOURNAL_TITLES.ACS_AM,
  apiJournalId: API_AM_ID,
  configs: ACS_AM_MANUSCRIPT_CONFIGS,
  loadEditors: getAMEditors,
  testData: amData,
  specialIssuePattern: 'Functional Aerogels VSI',
  sectionPattern: 'Applications of Polymer',
  radioForm: { kind: 'coverArt' },
};

export const ES_SUBMISSION: JournalSubmissionDescriptor = {
  code: JOURNAL_CODE.ES,
  label: 'ACS ES',
  path: JOURNAL_PATHS.ACS_ES,
  title: JOURNAL_TITLES.ACS_ES,
  apiJournalId: API_ES_ID,
  configs: ACS_ES_MANUSCRIPT_CONFIGS,
  loadEditors: getEditors,
  testData: esData,
  // ES intentionally uses the context defaults for section / special issue.
  radioForm: { kind: 'coverArt' },
};

export const JA_SUBMISSION: JournalSubmissionDescriptor = {
  code: JOURNAL_CODE.JA,
  label: 'ACS JA',
  path: JOURNAL_PATHS.ACS_JA,
  title: JOURNAL_TITLES.ACS_JA,
  apiJournalId: API_JA_ID,
  configs: ACS_JA_MANUSCRIPT_CONFIGS,
  loadEditors: getJAEditors,
  testData: jaData,
  specialIssuePattern: 'Excellence in Chemistry VSI',
  sectionPattern: '',
  radioForm: { kind: 'cif' },
};

export const JF_SUBMISSION: JournalSubmissionDescriptor = {
  code: JOURNAL_CODE.JF,
  label: 'ACS JF',
  path: JOURNAL_PATHS.ACS_JF,
  title: JOURNAL_TITLES.ACS_JF,
  apiJournalId: API_JF_ID,
  configs: ACS_JF_MANUSCRIPT_CONFIGS,
  loadEditors: getJFEditors,
  testData: jfData,
  specialIssuePattern: 'XXXII International Conference',
  sectionPattern: 'Chemistry and Biology',
  radioForm: { kind: 'coverArt' },
};

export const JO_SUBMISSION: JournalSubmissionDescriptor = {
  code: JOURNAL_CODE.JO,
  label: 'ACS JO',
  path: JOURNAL_PATHS.ACS_JO,
  title: JOURNAL_TITLES.ACS_JO,
  apiJournalId: API_JO_ID,
  configs: ACS_JO_MANUSCRIPT_CONFIGS,
  loadEditors: getJOEditors,
  testData: joData,
  specialIssuePattern: 'Skeletal Editing, Molecular Metamorphosis',
  sectionPattern: '',
  radioForm: { kind: 'dataAvailability' },
};

export const OL_SUBMISSION: JournalSubmissionDescriptor = {
  code: JOURNAL_CODE.OL,
  label: 'ACS OL',
  path: JOURNAL_PATHS.ACS_OL,
  title: JOURNAL_TITLES.ACS_OL,
  apiJournalId: API_OL_ID,
  configs: ACS_OL_MANUSCRIPT_CONFIGS,
  loadEditors: getOLEditors,
  testData: olData,
  specialIssuePattern: 'Skeletal Editing',
  sectionPattern: '',
  radioForm: {
    kind: 'dataAvailability',
    radioFormSet: COMMUNICATION_MANUSCRIPT_INFO,
  },
};

export const SE_SUBMISSION: JournalSubmissionDescriptor = {
  code: JOURNAL_CODE.SE,
  label: 'ACS SE',
  path: JOURNAL_PATHS.ACS_SE,
  title: JOURNAL_TITLES.ACS_SE,
  apiJournalId: API_SE_ID,
  configs: ACS_SE_MANUSCRIPT_CONFIGS,
  loadEditors: getSEEditors,
  testData: seData,
  specialIssuePattern: 'CRISPR in Sensing',
  sectionPattern: '',
  radioForm: { kind: 'coverArt' },
};

export const EA_SUBMISSION: JournalSubmissionDescriptor = {
  code: JOURNAL_CODE.EA,
  label: 'ACS EA',
  path: JOURNAL_PATHS.ACS_EA,
  title: JOURNAL_TITLES.ACS_EA,
  // EA omits the API journal id (no section/special-issue lookup) by design.
  configs: ACS_EA_MANUSCRIPT_CONFIGS,
  loadEditors: getEAEditors,
  // EA reuses the ES manuscript test data (authors / funders), matching the
  // original per-journal specs.
  testData: esData,
  specialIssuePattern: EA_SPECIAL_ISSUE_TITLE,
  radioForm: { kind: 'coverArt' },
};
