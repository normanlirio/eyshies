import { ManuscriptTypeEnum } from '../types/enums';
import { ManuscriptTestConfigJO } from '../types/interfaces';
import { additionsCorrections, research } from './config-builder';

export const ACS_OL_MANUSCRIPT_TYPES: readonly ManuscriptTypeEnum[] = [
  ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS,
  ManuscriptTypeEnum.COMMUNICATION,
];

export const ACS_OL_MANUSCRIPT_CONFIGS: ManuscriptTestConfigJO[] = [
  additionsCorrections(),
  research(ManuscriptTypeEnum.COMMUNICATION, {
    hasManuscriptInfoRadioForms: true,
  }),
];
