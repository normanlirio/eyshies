// Journals RAG — scope configuration.
//
// We only ingest requirements for the journals under test:
//   - batch 0:  AM, ES, JA, JF, JO, OL, SE
//   - batch A:  EA (ACS ES&T Air)
//
// Titles below are the exact display names as they appear in the first column
// of "2025 Journals.csv", matched against each data row. Codes mirror
// JOURNAL_TITLES / JOURNAL_CODE in
// tests/system/fixtures/config/journal-titles.ts.
const JOURNALS = {
  AM: { code: 'ACS_AM', title: 'ACS Applied Materials & Interfaces', batch: 'batch0' },
  ES: { code: 'ACS_ES', title: 'Environmental Science & Technology', batch: 'batch0' },
  JA: { code: 'ACS_JA', title: 'Journal of the American Chemical Society', batch: 'batch0' },
  JF: { code: 'ACS_JF', title: 'Journal of Agricultural and Food Chemistry', batch: 'batch0' },
  JO: { code: 'ACS_JO', title: 'The Journal of Organic Chemistry', batch: 'batch0' },
  OL: { code: 'ACS_OL', title: 'Organic Letters', batch: 'batch0' },
  SE: { code: 'ACS_SE', title: 'ACS Sensors', batch: 'batch0' },
  // ACS ES&T Air is in scope but is NOT present in the current 2025 Journals
  // export. Ingest reports it as a gap until its requirements source is added.
  EA: { code: 'ACS_EA', title: 'ACS ES&T Air', batch: 'batchA' },
};

function normalizeTitle(title) {
  return String(title)
    .replace(/﻿/g, '') // strip BOM
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

// Exact-title -> short code lookup used while parsing the export.
const TITLE_TO_SHORT = Object.fromEntries(
  Object.entries(JOURNALS).map(([short, j]) => [normalizeTitle(j.title), short]),
);

function shortForTitle(title) {
  return TITLE_TO_SHORT[normalizeTitle(title)] || null;
}

module.exports = { JOURNALS, shortForTitle, normalizeTitle };
