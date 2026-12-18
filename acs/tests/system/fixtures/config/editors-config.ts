import { EditorsData, JournalConfig } from '@/system/fixtures/types/editors';
import { JOURNAL_PATHS } from '@/system/fixtures/journal-config/journal-configs';
import {
  API_AM_EDITOR,
  API_AM_ID,
  API_EA_EDITOR,
  API_EA_ID,
  API_ES_EDITOR,
  API_ES_ID,
  API_JA_EDITOR,
  API_JA_ID,
  API_JF_EDITOR,
  API_JF_ID,
  API_JO_EDITOR,
  API_JO_ID,
  API_OL_EDITOR,
  API_OL_ID,
  API_SE_EDITOR,
  API_SE_ID,
} from '../journal-config/api-endpoints';

export const editorsData: EditorsData = {
  EDITORS: [],
  AM_EDITORS: [],
  JA_EDITORS: [],
  JO_EDITORS: [],
  JF_EDITORS: [],
  OL_EDITORS: [],
  SE_EDITORS: [],
  EA_EDITORS: [],
};

export const JOURNAL_CONFIGS: JournalConfig[] = [
  {
    key: 'EDITORS',
    name: 'ES',
    path: JOURNAL_PATHS.ACS_ES,
    apiEndpoint: API_ES_EDITOR,
    ID: API_ES_ID,
  },
  {
    key: 'AM_EDITORS',
    name: 'AM',
    path: JOURNAL_PATHS.ACS_AM,
    apiEndpoint: API_AM_EDITOR,
    ID: API_AM_ID,
  },
  {
    key: 'JA_EDITORS',
    name: 'JA',
    path: JOURNAL_PATHS.ACS_JA,
    apiEndpoint: API_JA_EDITOR,
    ID: API_JA_ID,
  },
  {
    key: 'JO_EDITORS',
    name: 'JO',
    path: JOURNAL_PATHS.ACS_JO,
    apiEndpoint: API_JO_EDITOR,
    ID: API_JO_ID,
  },
  {
    key: 'JF_EDITORS',
    name: 'JF',
    path: JOURNAL_PATHS.ACS_JF,
    apiEndpoint: API_JF_EDITOR,
    ID: API_JF_ID,
  },
  {
    key: 'OL_EDITORS',
    name: 'OL',
    path: JOURNAL_PATHS.ACS_OL,
    apiEndpoint: API_OL_EDITOR,
    ID: API_OL_ID,
  },
  {
    key: 'SE_EDITORS',
    name: 'SE',
    path: JOURNAL_PATHS.ACS_SE,
    apiEndpoint: API_SE_EDITOR,
    ID: API_SE_ID,
  },
  {
    key: 'EA_EDITORS',
    name: 'EA',
    path: JOURNAL_PATHS.ACS_EA,
    apiEndpoint: API_EA_EDITOR,
    ID: API_EA_ID,
  },
];
