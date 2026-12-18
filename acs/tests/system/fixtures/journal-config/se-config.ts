import { ManuscriptTypeEnum } from '../types/enums';
import { ManuscriptTestConfig } from '../types/interfaces';
import { additionsCorrections, research } from './config-builder';

export const ACS_SE_MANUSCRIPT_TYPES: readonly ManuscriptTypeEnum[] = [
  ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS,
  ManuscriptTypeEnum.ARTICLE,
  ManuscriptTypeEnum.COMMENT,
  ManuscriptTypeEnum.LETTER,
  ManuscriptTypeEnum.PERSPECTIVE,
  ManuscriptTypeEnum.REVIEW,
];

export const ACS_SE_MANUSCRIPT_CONFIGS: ManuscriptTestConfig[] = [
  additionsCorrections(),
  research(ManuscriptTypeEnum.ARTICLE),
  research(ManuscriptTypeEnum.COMMENT),
  research(ManuscriptTypeEnum.LETTER),
  research(ManuscriptTypeEnum.PERSPECTIVE),
  research(ManuscriptTypeEnum.REVIEW),
];
