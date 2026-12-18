export interface Editor {
  full: string;
  display: string;
}

export interface EditorsData {
  EDITORS: Editor[];
  AM_EDITORS: Editor[];
  JA_EDITORS: Editor[];
  JO_EDITORS: Editor[];
  JF_EDITORS: Editor[];
  OL_EDITORS: Editor[];
  SE_EDITORS: Editor[];
  EA_EDITORS: Editor[];
}

export interface JournalConfig {
  key: keyof EditorsData;
  name: string;
  path: string;
  apiEndpoint: string;
  ID: string;
}
