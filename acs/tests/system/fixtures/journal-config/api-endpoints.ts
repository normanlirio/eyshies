/**
 * Common API endpoints used across test files
 * These endpoints are used with waitForApiResponse() method
 */

export const API_ENDPOINTS = {
  // Main API endpoint to wait for after navigation/login
  GOOGLE_COLLECT: 'https://www.google-analytics.com/g/collect?',
  // Lowercase `publications` in the second segment — that is what the app
  // actually requests (captured live 2026-11-11:
  // .../Core/Publications/publications/form/acs/acs-es). The capitalised
  // spelling that used to be here matched nothing; URL matching is
  // case-sensitive.
  JOURNAL_FORM:
    'https://api-platform-preprod.chronoshub.io/Core/Publications/publications/form/acs/',
  SUBMISSION:
    'https://api-platform-preprod.chronoshub.io/Core/Publications/Publications/',
  SESSION:
    'https://api-platform-preprod.chronoshub.io/core/usermanagement/user/issessionactive',
  TYPEAHEAD:
    'https://api-platform-preprod.chronoshub.io/Integration/Ringgold/Institution/Typeahead',
  EA: 'https://api-platform-preprod.chronoshub.io/Core/Publications/Publications/form/acs/acs-ea/',
  EZ: 'https://api-platform-preprod.chronoshub.io/Core/Publications/Publications/form/acs/acs-ez/',
  AUTHOR_TYPES:
    'https://publishprep.acs.org/handlers/api/platform/acs/publications/authortypes',
  ES_ID: 'acs-es',
  AM_ID: 'acs-am',
  JO_ID: 'acs-jo',
  JA_ID: 'acs-ja',
  JF_ID: 'acs-jf',
  SE_ID: 'acs-se',
  OL_ID: 'acs-ol',
  EA_ID: 'acs-ea',
  ES_ROLE_EDITOR: '0013-936X?role=editor',
  AM_ROLE_EDITOR: '1944-8244?role=editor',
  JO_ROLE_EDITOR: '0022-3263?role=editor',
  JA_ROLE_EDITOR: '0002-7863?role=editor',
  JF_ROLE_EDITOR: '0021-8561?role=editor',
  SE_ROLE_EDITOR: '2379-3694?role=editor',
  OL_ROLE_EDITOR: '1523-7060?role=editor',
  EA_ROLE_EDITOR: '2837-1402?role=editor',
  ARTICLE: '?manuscriptTypeCode=Article&workflow=original',
  COMMUNICATION: '?manuscriptTypeCode=Communication&workflow=original',
} as const;

// Backward compatibility exports
export const {
  GOOGLE_COLLECT: API_GOOGLE_COLLECT,
  JOURNAL_FORM: API_JOURNAL_FORM_URL,
  TYPEAHEAD: API_TYPEAHEAD_URL,
  SUBMISSION: API_SUBMISSION_URL,
  SESSION: API_SESSION_URL,
  EA: API_EA_URL,
  EZ: API_EZ_URL,
  AUTHOR_TYPES: API_AUTHOR_TYPES_URL,
  ES_ID: API_ES_ID,
  AM_ID: API_AM_ID,
  JA_ID: API_JA_ID,
  JF_ID: API_JF_ID,
  JO_ID: API_JO_ID,
  SE_ID: API_SE_ID,
  OL_ID: API_OL_ID,
  EA_ID: API_EA_ID,
  ES_ROLE_EDITOR: API_ES_EDITOR,
  AM_ROLE_EDITOR: API_AM_EDITOR,
  JA_ROLE_EDITOR: API_JA_EDITOR,
  JF_ROLE_EDITOR: API_JF_EDITOR,
  JO_ROLE_EDITOR: API_JO_EDITOR,
  SE_ROLE_EDITOR: API_SE_EDITOR,
  OL_ROLE_EDITOR: API_OL_EDITOR,
  EA_ROLE_EDITOR: API_EA_EDITOR,
  ARTICLE: API_ARTICLE,
  COMMUNICATION: API_COMMUNICATION,
} = API_ENDPOINTS;
