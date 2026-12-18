export const JOURNAL_TITLES = {
  ACS_ES: 'Environmental Science & Technology',
  ACS_ES_LETTERS: 'Environmental Science & Technology Letters',
  ACS_NANO: 'ACS Nano',
  ACS_CATALYSIS: 'ACS Catalysis',
  ACS_APPLIED_MATERIALS_INTERFACES: 'ACS Applied Materials & Interfaces',
  ACS_OL: 'Organic Letters',
  ACS_AM: 'ACS Applied Materials & Interfaces',
  ACS_JA: 'Journal of the American Chemical Society',
  ACS_JF: 'Journal of Agricultural and Food Chemistry',
  ACS_JO: 'The Journal of Organic Chemistry',
  ACS_SE: 'ACS Sensors',
  ACS_EA: 'ACS ES&T Air',
  // Not a workflow journal — a transfer TARGET (jo/jf/ea land here).
  ACS_AO: 'ACS Omega',
};

// Ordered journal list (code + short label) the ingestion-verification specs
// iterate over. Shared so the resubmission- and revision-ingestion specs stay
// in sync instead of each keeping its own copy.
export const INGESTION_JOURNALS: { code: string; label: string }[] = [
  { code: 'es', label: 'ACS ES' },
  { code: 'se', label: 'ACS SE' },
  { code: 'am', label: 'ACS AM' },
  { code: 'ja', label: 'ACS JA' },
  { code: 'jo', label: 'ACS JO' },
  { code: 'jf', label: 'ACS JF' },
  { code: 'ol', label: 'ACS OL' },
  { code: 'ea', label: 'ACS EA' },
];

export const JOURNAL_CODE = {
  OL: 'ACS_OL',
  AM: 'ACS_AM',
  ES: 'ACS_ES',
  SE: 'ACS_SE',
  JO: 'ACS_JO',
  JF: 'ACS_JF',
  JA: 'ACS_JA',
  EA: 'ACS_EA',
};
