import { ManuscriptTypeEnum } from '../types/enums';
import { ManuscriptTestConfig } from '../types/interfaces';
import {
  additionsCorrections,
  BASIC_FIELDS,
  manuscriptConfig,
  research,
} from './config-builder';

export const ACS_AM_MANUSCRIPT_TYPES: readonly ManuscriptTypeEnum[] = [
  ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS,
  ManuscriptTypeEnum.ARTICLE,
  ManuscriptTypeEnum.COMMENT,
  ManuscriptTypeEnum.PROPOSAL,
];

export const ACS_AM_MANUSCRIPT_CONFIGS: ManuscriptTestConfig[] = [
  additionsCorrections(),
  research(ManuscriptTypeEnum.ARTICLE, { hasSectionSelection: true }),
  research(ManuscriptTypeEnum.COMMENT),
  manuscriptConfig(ManuscriptTypeEnum.PROPOSAL, {
    funders: false,
    fieldsToFill: BASIC_FIELDS,
  }),
];
