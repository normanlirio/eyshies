import {
  EDITORS,
  FIRST_NAMES,
  LAST_NAMES,
} from '@/system/fixtures/testdata-people';
import { MANUSCRIPT_INFORMATION } from '../fixtures/section-testdata/manuscript-info';
import { Editors } from '../fixtures/types/types';
import { ManuscriptTypeEnum } from '../fixtures/types/enums';
import { test } from '../fixtures/types/interfaces';
import { PROJECT_NAMES } from '../constants/project-setup';
import * as Tags from '../constants/tags';
import { JOURNAL_CODE } from '../fixtures/config/journal-titles';
export function generateManuscriptTitle(baseName: string): string {
  const now = new Date();
  const date = now.toISOString().split('T')[0]; // e.g. 2025-10-13
  const time = now.toTimeString().split(' ')[0].replace(/:/g, ''); // e.g. 194523
  const uniqueCode = Math.random().toString(36).substring(2, 8); // e.g. kf4z9q

  return `${baseName}_${date}_${time}_${uniqueCode}`;
}

export function getAutomatedTimestamp(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');

  return `${month}${day}-${hours}${minutes}`;
}

export function formatDate(
  date: Date = new Date(),
  timezone: string = 'UTC',
): string {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const parts = formatter.formatToParts(date);
  const day = parts.find((p) => p.type === 'day')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const year = parts.find((p) => p.type === 'year')?.value;

  return `${day} ${month} ${year}`;
}

export function getTodayFormatted(): string {
  return formatDate(new Date(), 'UTC');
}

/**
 * Generates a random email address with the chronoshubqaautomation.com domain
 * @param options - Configuration options for email generation
 * @returns A randomly generated email address
 */
export function generateRandomEmail(options?: {
  prefix?: string;
  includeNumbers?: boolean;
  includeTimestamp?: boolean;
  length?: number;
}): string {
  const {
    prefix = 'test',
    includeNumbers = true,
    includeTimestamp = false,
    length = 10,
  } = options || {};

  const chars = 'abcdefghijklmnopqrstuvwxyz';
  const numbers = '0123456789';
  const domain = 'chronoshubqaautomation.com';

  let randomString = '';

  // Generate random alphanumeric string
  for (let i = 0; i < length; i++) {
    if (includeNumbers && Math.random() > 0.7) {
      randomString += numbers.charAt(
        Math.floor(Math.random() * numbers.length),
      );
    } else {
      randomString += chars.charAt(Math.floor(Math.random() * chars.length));
    }
  }

  let emailLocalPart = prefix ? `${prefix}_${randomString}` : randomString;

  if (includeTimestamp) {
    const timestamp = Date.now();
    emailLocalPart += `_${timestamp}`;
  }

  return `${emailLocalPart}@${domain}`;
}

/**
 * Generates a random last name
 * @returns A randomly generated last name
 */
export function generateRandomLastName(): string {
  const randomIndex = Math.floor(Math.random() * LAST_NAMES.length);
  return LAST_NAMES[randomIndex];
}

export function generateRandomFirstName(): string {
  const randomIndex = Math.floor(Math.random() * FIRST_NAMES.length);
  return FIRST_NAMES[randomIndex];
}

export function getManuscriptAuthorInfo(author: string) {
  return MANUSCRIPT_INFORMATION.authors.find(
    (info) => info.first_name === author,
  );
}

// fixtures/manuscript-factory.ts
export const createIngestionTestData = (
  journalCode: string,
  editors: Editors[] = EDITORS,
) => ({
  title: `Test Ingestion - ${journalCode} ${getTodayFormatted()} ${getAutomatedTimestamp()}`,
  reviewers: Array.from({ length: 4 }, () => ({
    email: generateRandomEmail(),
    firstName: generateRandomFirstName(),
    lastName: generateRandomLastName(),
    get fullName() {
      return `${this.firstName} ${this.lastName}`;
    },
  })),
  preferredEditors: editors.slice(0, 4),
  nonPreferredEditors: editors.slice(4, 8),
});

// Each manuscript type's ingestion tags. Submission tags are the same list with
// `@ingestion` swapped for `@submissions` (every SUBMISSIONS_* constant mirrors
// its INGESTION_* twin), so the submission variant is derived, not duplicated.
const INGESTION_TAG_MAP: Record<string, string[]> = {
  [ManuscriptTypeEnum.ARTICLE]: [Tags.INGESTION, Tags.INGESTION_ARTICLE],
  [ManuscriptTypeEnum.COMMUNICATION]: [
    Tags.INGESTION,
    Tags.INGESTION_COMMUNICATION,
  ],
  [ManuscriptTypeEnum.COMMENT]: [Tags.INGESTION, Tags.INGESTION_COMMENT],
  [ManuscriptTypeEnum.CORRESPONDENCE]: [
    Tags.INGESTION,
    Tags.INGESTION_CORRESPONDENCE,
  ],
  [ManuscriptTypeEnum.CORRESPONDENCE_REBUTTAL]: [
    Tags.INGESTION,
    Tags.INGESTION_CORRESPONDENCE_REBUTTAL,
  ],
  [ManuscriptTypeEnum.FEATURE]: [Tags.INGESTION, Tags.INGESTION_FEATURE],
  [ManuscriptTypeEnum.LETTER]: [Tags.INGESTION, Tags.INGESTION_LETTER],
  [ManuscriptTypeEnum.NOTE]: [Tags.INGESTION, Tags.INGESTION_NOTE],
  [ManuscriptTypeEnum.PERSPECTIVE]: [Tags.INGESTION, Tags.INGESTION_PERSPECTIVE],
  [ManuscriptTypeEnum.POLICY_ANALYSIS]: [
    Tags.INGESTION,
    Tags.INGESTION_POLICY_ANALYSIS,
  ],
  [ManuscriptTypeEnum.REVIEW]: [Tags.INGESTION, Tags.INGESTION_REVIEW],
  [ManuscriptTypeEnum.SPECIAL_ISSUE_PREFACE]: [
    Tags.INGESTION,
    Tags.INGESTION_SPECIAL_ISSUE_PREFACE,
  ],
  [ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS]: [
    Tags.INGESTION,
    Tags.INGESTION_ADDITIONS_AND_CORRECTIONS,
  ],
  [ManuscriptTypeEnum.EDITORIAL]: [Tags.INGESTION, Tags.INGESTION_EDITORIAL],
  [ManuscriptTypeEnum.LETTER_TO_EDITOR]: [
    Tags.INGESTION,
    Tags.INGESTION_LETTER_TO_EDITOR,
  ],
  [ManuscriptTypeEnum.SPOTLIGHT]: [Tags.INGESTION, Tags.INGESTION_SPOTLIGHT],
  [ManuscriptTypeEnum.VIEWPOINT]: [Tags.INGESTION, Tags.INGESTION_VIEWPOINT],
  [ManuscriptTypeEnum.PROPOSAL]: [Tags.INGESTION, Tags.INGESTION_PROPOSAL],
};

const toSubmissionTag = (tag: string): string =>
  tag.replace('@ingestion', '@submissions');

const ingestionBaseTags = (mscType: ManuscriptTypeEnum): string[] =>
  INGESTION_TAG_MAP[mscType] || [Tags.INGESTION];

// JA runs Article tests only, not Communication.
const isJaCommunicationSkip = (
  mscType: ManuscriptTypeEnum,
  journalCode?: string,
): boolean =>
  journalCode === JOURNAL_CODE.JA &&
  mscType === ManuscriptTypeEnum.COMMUNICATION;

/**
 * Get test tags based on manuscript type and optionally journal
 * @param mscType - The manuscript type enum value
 * @param journalCode - Optional journal code (e.g., 'OL', 'ES', 'JA')
 * @param includeSubmissionTags - Also append the @submissions* variants
 * @returns Array of test tags for the given manuscript type and journal
 */
export const getTags = (
  mscType: ManuscriptTypeEnum,
  journalCode?: string,
  includeSubmissionTags: boolean = false,
): string[] => {
  if (isJaCommunicationSkip(mscType, journalCode)) {
    return ['@skip_ja_communication'];
  }

  const baseTags = ingestionBaseTags(mscType);
  return includeSubmissionTags
    ? [...baseTags, ...baseTags.map(toSubmissionTag)]
    : baseTags;
};

export const getSubmissionTags = (
  mscType: ManuscriptTypeEnum,
  journalCode?: string,
): string[] => {
  if (isJaCommunicationSkip(mscType, journalCode)) {
    return ['@skip_ja_communication'];
  }

  return ingestionBaseTags(mscType).map(toSubmissionTag);
};

export const isProject = (
  projectName: string = PROJECT_NAMES.INGEST_SUBMISSIONS,
) => {
  return test.info().project.name === projectName;
};

export const isIngestionProject = () => {
  const currentProject = test.info().project.name;
  return (
    currentProject === PROJECT_NAMES.INGEST_SUBMISSIONS ||
    currentProject === PROJECT_NAMES.PRE_INGESTION_SUBMISSIONS
  );
};
