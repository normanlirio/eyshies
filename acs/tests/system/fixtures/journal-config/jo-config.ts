import { ManuscriptTypeEnum } from '../types/enums';
import { ManuscriptTestConfigJO } from '../types/interfaces';
import { additionsCorrections, research } from './config-builder';

export const ACS_JO_MANUSCRIPT_TYPES: readonly ManuscriptTypeEnum[] = [
  ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS,
  ManuscriptTypeEnum.ARTICLE,
  ManuscriptTypeEnum.NOTE,
];

export const ACS_JO_MANUSCRIPT_CONFIGS: ManuscriptTestConfigJO[] = [
  additionsCorrections(),
  research(ManuscriptTypeEnum.ARTICLE, { hasManuscriptInfoRadioForms: true }),
  research(ManuscriptTypeEnum.NOTE, {
    hasManuscriptInfoRadioForms: true,
    hasEditorPreferences: false,
  }),
];
