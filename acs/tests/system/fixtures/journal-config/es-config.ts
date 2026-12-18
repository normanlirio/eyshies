import { ManuscriptTypeEnum } from '../types/enums';
import { ManuscriptTestConfig } from '../types/interfaces';
import {
  additionsCorrections,
  BASIC_FIELDS,
  manuscriptConfig,
  research,
} from './config-builder';
import { DETAILS_COMMENTS_SET1 } from '../section-testdata/details-comments';

export const ACS_ES_MANUSCRIPT_TYPES: readonly ManuscriptTypeEnum[] = [
  ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS,
  ManuscriptTypeEnum.ARTICLE,
  ManuscriptTypeEnum.CORRESPONDENCE_REBUTTAL,
  ManuscriptTypeEnum.EDITORIAL,
  ManuscriptTypeEnum.FEATURE,
  ManuscriptTypeEnum.LETTER_TO_EDITOR,
  ManuscriptTypeEnum.PERSPECTIVE,
  ManuscriptTypeEnum.POLICY_ANALYSIS,
  ManuscriptTypeEnum.REVIEW,
  ManuscriptTypeEnum.SPOTLIGHT,
  ManuscriptTypeEnum.VIEWPOINT,
];

export const ACS_ES_MANUSCRIPT_CONFIGS: ManuscriptTestConfig[] = [
  additionsCorrections(),
  research(ManuscriptTypeEnum.ARTICLE, { hasSectionSelection: true }),
  manuscriptConfig(ManuscriptTypeEnum.CORRESPONDENCE_REBUTTAL, {
    hasSpecialIssueSelection: true,
  }),
  manuscriptConfig(ManuscriptTypeEnum.EDITORIAL, {
    hasSpecialIssueSelection: true,
    hasCoverArt: true,
    detailsCommentsSet: DETAILS_COMMENTS_SET1,
    fieldsToFill: BASIC_FIELDS,
  }),
  manuscriptConfig(ManuscriptTypeEnum.LETTER_TO_EDITOR, {
    hasSpecialIssueSelection: true,
  }),
  manuscriptConfig(ManuscriptTypeEnum.SPOTLIGHT, {
    hasSpecialIssueSelection: true,
  }),
  manuscriptConfig(ManuscriptTypeEnum.VIEWPOINT, {
    hasSpecialIssueSelection: true,
  }),
  research(ManuscriptTypeEnum.FEATURE),
  research(ManuscriptTypeEnum.PERSPECTIVE),
  research(ManuscriptTypeEnum.POLICY_ANALYSIS),
  research(ManuscriptTypeEnum.REVIEW),
];
