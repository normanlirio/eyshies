import { ManuscriptTypeEnum } from '../types/enums';
import { ManuscriptTestConfigJA } from '../types/interfaces';
import {
  additionsCorrections,
  BASIC_FIELDS,
  manuscriptConfig,
  research,
} from './config-builder';

export const ACS_JA_MANUSCRIPT_TYPES: readonly ManuscriptTypeEnum[] = [
  ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS,
  ManuscriptTypeEnum.ARTICLE,
  ManuscriptTypeEnum.COMMUNICATION,
  ManuscriptTypeEnum.PROPOSAL,
];

export const ACS_JA_MANUSCRIPT_CONFIGS: ManuscriptTestConfigJA[] = [
  additionsCorrections(),
  research(ManuscriptTypeEnum.ARTICLE, { hasCIF: true }),
  research(ManuscriptTypeEnum.COMMUNICATION, { hasCIF: true }),
  manuscriptConfig(ManuscriptTypeEnum.PROPOSAL, {
    hasCIF: false,
    funders: false,
    fieldsToFill: BASIC_FIELDS,
  }),
  research(ManuscriptTypeEnum.REVIEW, { hasCIF: true, runTest: false }),
];
