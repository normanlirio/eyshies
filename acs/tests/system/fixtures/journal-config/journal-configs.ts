export const JOURNAL_PATHS = {
  ACS_OL: '/app/submission?journal=acs-ol',
  ACS_JO: '/app/submission?journal=acs-jo',
  ACS_AM: '/app/submission?journal=acs-am',
  ACS_ES: '/app/submission?journal=acs-es',
  ACS_SE: '/app/submission?journal=acs-se',
  ACS_JA: '/app/submission?journal=acs-ja',
  ACS_JF: '/app/submission?journal=acs-jf',
  ACS_EA: '/app/submission?journal=acs-ea',
  ACS_EZ: '/app/submission?journal=acs-ez',
  // ACS Omega — the journal jo/jf/ea transfers land in.
  ACS_AO: '/app/submission?journal=acs-ao',
} as const;

export const APP_PATHS = {
  DASHBOARD: '/app/dashboard',
  LOGIN: '/app/login?code=1000',
} as const;

export const JOURNAL_PATHS_ARRAY = Object.entries(JOURNAL_PATHS).map(
  ([key, path]) => ({
    key,
    path,
  }),
);
