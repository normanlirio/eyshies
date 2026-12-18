/**
 * Builders for the per-journal manuscript configs.
 *
 * Each config is `manuscriptConfig(type, overrides)` — defaults cover the common
 * case, overrides state only what differs. `additionsCorrections()` and
 * `research()` wrap the two dominant shapes.
 */
import {
  DETAILS_COMMENTS_SET1,
  DETAILS_COMMENTS_SET2,
} from '../section-testdata/details-comments';
import { ManuscriptTypeEnum } from '../types/enums';
import { ManuscriptKeys, ManuscriptTestConfig } from '../types/interfaces';

/** The four Details & Comments fields every submission fills. */
export const BASIC_FIELDS: ManuscriptTestConfig['fieldsToFill'] = {
  openAccessMandates: true,
  openAccessChargePayment: true,
  previousSubmission: true,
  previousSubmissionDetails: true,
};

/** BASIC_FIELDS plus the two conflict-of-interest fields (reviewed submissions). */
export const FULL_FIELDS: ManuscriptTestConfig['fieldsToFill'] = {
  ...BASIC_FIELDS,
  conflictOfInterest: true,
  natureOfCompetingInterest: true,
};

/** Each manuscript type maps to exactly one page-object key. */
const TYPE_TO_KEY: Record<ManuscriptTypeEnum, ManuscriptKeys> = {
  [ManuscriptTypeEnum.ARTICLE]: 'article',
  [ManuscriptTypeEnum.COMMENT]: 'comment',
  [ManuscriptTypeEnum.COMMUNICATION]: 'communication',
  // CORRESPONDENCE has no dedicated page object; it reuses the rebuttal key
  // (never referenced by any journal config today).
  [ManuscriptTypeEnum.CORRESPONDENCE]: 'correspondenceRebuttal',
  [ManuscriptTypeEnum.CORRESPONDENCE_REBUTTAL]: 'correspondenceRebuttal',
  [ManuscriptTypeEnum.FEATURE]: 'feature',
  [ManuscriptTypeEnum.LETTER]: 'letter',
  [ManuscriptTypeEnum.NOTE]: 'note',
  [ManuscriptTypeEnum.PERSPECTIVE]: 'perspective',
  [ManuscriptTypeEnum.POLICY_ANALYSIS]: 'policyAnalysis',
  [ManuscriptTypeEnum.REVIEW]: 'review',
  [ManuscriptTypeEnum.SPECIAL_ISSUE_PREFACE]: 'specialIssuePreface',
  [ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS]: 'additionsCorrections',
  [ManuscriptTypeEnum.EDITORIAL]: 'editorial',
  [ManuscriptTypeEnum.LETTER_TO_EDITOR]: 'letterToEditor',
  [ManuscriptTypeEnum.SPOTLIGHT]: 'spotlight',
  [ManuscriptTypeEnum.VIEWPOINT]: 'viewpoint',
  [ManuscriptTypeEnum.PROPOSAL]: 'proposal',
};

/** Everything a caller may override; `type`/`manuscriptKey` are derived. */
export type ConfigOverrides = Partial<
  Omit<ManuscriptTestConfig, 'type' | 'manuscriptKey'>
>;

/**
 * One manuscript config: common defaults plus per-type overrides. Defaults are
 * no abstract, no reviewers/editors, funders on, full conflict-of-interest.
 */
export function manuscriptConfig(
  type: ManuscriptTypeEnum,
  overrides: ConfigOverrides = {},
): ManuscriptTestConfig {
  return {
    type,
    manuscriptKey: TYPE_TO_KEY[type],
    runTest: true,
    hasAbstract: false,
    hasSectionSelection: false,
    hasSpecialIssueSelection: false,
    hasCoverArt: false,
    hasReviewerSuggestions: false,
    hasEditorPreferences: false,
    detailsCommentsSet: DETAILS_COMMENTS_SET2,
    funders: true,
    fieldsToFill: FULL_FIELDS,
    ...overrides,
  };
}

/** The "Additions and Corrections" row — identical across every journal. */
export function additionsCorrections(): ManuscriptTestConfig {
  return manuscriptConfig(ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS, {
    detailsCommentsSet: DETAILS_COMMENTS_SET1,
    fieldsToFill: BASIC_FIELDS,
  });
}

/**
 * A fully-reviewed research submission: abstract, special issue, reviewers and
 * editors all on. Override for journal-specific extras.
 */
export function research(
  type: ManuscriptTypeEnum,
  overrides: ConfigOverrides = {},
): ManuscriptTestConfig {
  return manuscriptConfig(type, {
    hasAbstract: true,
    hasSpecialIssueSelection: true,
    hasReviewerSuggestions: true,
    hasEditorPreferences: true,
    ...overrides,
  });
}
