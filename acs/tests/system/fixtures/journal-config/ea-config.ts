import { ManuscriptTypeEnum } from '../types/enums';
import { ManuscriptTestConfig } from '../types/interfaces';
import {
  additionsCorrections,
  manuscriptConfig,
  research,
} from './config-builder';

export const ACS_EA_MANUSCRIPT_TYPES: readonly ManuscriptTypeEnum[] = [
  ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS,
  ManuscriptTypeEnum.ARTICLE,
  ManuscriptTypeEnum.CORRESPONDENCE_REBUTTAL,
  ManuscriptTypeEnum.FEATURE,
  ManuscriptTypeEnum.LETTER_TO_EDITOR,
  ManuscriptTypeEnum.PERSPECTIVE,
  ManuscriptTypeEnum.POLICY_ANALYSIS,
  ManuscriptTypeEnum.REVIEW,
  ManuscriptTypeEnum.VIEWPOINT,
];

export const ACS_EA_MANUSCRIPT_CONFIGS: ManuscriptTestConfig[] = [
  additionsCorrections(),
  research(ManuscriptTypeEnum.ARTICLE),
  manuscriptConfig(ManuscriptTypeEnum.CORRESPONDENCE_REBUTTAL, {
    hasAbstract: true,
    hasSpecialIssueSelection: true,
  }),
  research(ManuscriptTypeEnum.FEATURE),
  manuscriptConfig(ManuscriptTypeEnum.LETTER_TO_EDITOR, {
    hasSpecialIssueSelection: true,
  }),
  research(ManuscriptTypeEnum.PERSPECTIVE),
  research(ManuscriptTypeEnum.POLICY_ANALYSIS),
  research(ManuscriptTypeEnum.REVIEW),
  manuscriptConfig(ManuscriptTypeEnum.VIEWPOINT, {
    hasSpecialIssueSelection: true,
  }),
];
