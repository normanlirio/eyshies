import { ManuscriptTypeEnum } from '../types/enums';
import { ManuscriptTestConfig } from '../types/interfaces';
import {
  additionsCorrections,
  manuscriptConfig,
  research,
} from './config-builder';

export const ACS_JF_MANUSCRIPT_TYPES: readonly ManuscriptTypeEnum[] = [
  ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS,
  ManuscriptTypeEnum.ARTICLE,
  ManuscriptTypeEnum.CORRESPONDENCE_REBUTTAL,
  ManuscriptTypeEnum.PERSPECTIVE,
  ManuscriptTypeEnum.REVIEW,
  ManuscriptTypeEnum.SPECIAL_ISSUE_PREFACE,
  ManuscriptTypeEnum.VIEWPOINT,
];

export const ACS_JF_MANUSCRIPT_CONFIGS: ManuscriptTestConfig[] = [
  additionsCorrections(),
  research(ManuscriptTypeEnum.ARTICLE, { hasSectionSelection: true }),
  manuscriptConfig(ManuscriptTypeEnum.CORRESPONDENCE_REBUTTAL, {
    hasAbstract: true,
    hasSpecialIssueSelection: true,
  }),
  research(ManuscriptTypeEnum.PERSPECTIVE),
  research(ManuscriptTypeEnum.REVIEW),
  research(ManuscriptTypeEnum.SPECIAL_ISSUE_PREFACE),
  manuscriptConfig(ManuscriptTypeEnum.VIEWPOINT, {
    hasSpecialIssueSelection: true,
  }),
];
