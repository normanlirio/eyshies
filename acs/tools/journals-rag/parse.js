// Journals RAG — CSV parser -> structured records.
//
// Turns "2025 Journals.csv" into structured, retrievable records — one per
// journal x submission-group x manuscript-type row — scoped to the journals we
// test (see scope.js).
const { parseCsv } = require('./csv');
const { shortForTitle, JOURNALS } = require('./scope');

// Column index -> field key, mirroring the CSV header order (28 columns).
const COLUMNS = [
  'journalName',
  'submissionGroups',
  'manuscriptTypes',
  'visibleToAuthor',
  'manuscriptStatus',
  'abstractRequired',
  'fileDesignationExtensions',
  'titleMaxDisplay',
  'maxInstitutionsPerAuthor',
  'orcidRequired',
  'preferredReviewers',
  'preferredEditors',
  'nonPreferredEditors',
  'nonPreferredReviewers',
  'specialIssue',
  'dataAvailabilityStatement',
  'cifDataCollection',
  'primaryResearchData',
  'fidForPublication',
  'fundingInformation',
  'openAccessMandates',
  'conflictOfInterest',
  'previousSubmission',
  'termsAndConditions',
  'coversQuestion',
  'permissionsAndCreditLines',
  'section',
  'submissionQuestions',
];

// Human labels for rendering the retrieval text (keyed by field).
const LABELS = {
  submissionGroups: 'Submission group',
  manuscriptTypes: 'Manuscript type',
  visibleToAuthor: 'Visible to author',
  manuscriptStatus: 'Manuscript status',
  abstractRequired: 'Abstract required',
  fileDesignationExtensions: 'File designation & extensions',
  titleMaxDisplay: 'Title max display',
  maxInstitutionsPerAuthor: 'Max institutions per author',
  orcidRequired: 'Submitting author ORCID required',
  preferredReviewers: 'Preferred reviewers',
  preferredEditors: 'Preferred editors',
  nonPreferredEditors: 'Non-preferred editors',
  nonPreferredReviewers: 'Non-preferred reviewers',
  specialIssue: 'Special issue',
  dataAvailabilityStatement: 'Data availability statement',
  cifDataCollection: 'CIF data collection',
  primaryResearchData: 'Primary research data',
  fidForPublication: 'FID for publication',
  fundingInformation: 'Funding information',
  openAccessMandates: 'Open access mandates',
  conflictOfInterest: 'Conflict of interest',
  previousSubmission: 'Previous submission to this journal',
  termsAndConditions: 'Terms and conditions',
  coversQuestion: 'Covers question',
  permissionsAndCreditLines: 'Permissions and credit lines',
  section: 'Section',
  submissionQuestions: 'Submission questions',
};

// Normalize a cell: collapse internal newlines/whitespace, dedupe comma/newline
// sub-values into a "; "-joined string.
function cleanCell(raw) {
  if (raw == null) return '';
  const parts = String(raw)
    .split(/[\n,]+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return [...new Set(parts)].join('; ');
}

// Build a natural-language rendering used for lexical retrieval.
function renderText(record) {
  const j = JOURNALS[record.journal];
  const lines = [`Journal: ${j.title} (${j.code}, ${record.journal}, ${j.batch}).`];
  for (const [field, label] of Object.entries(LABELS)) {
    const val = record.fields[field];
    if (val) lines.push(`${label}: ${val}.`);
  }
  return lines.join(' ');
}

function parse(csvText) {
  const rows = parseCsv(csvText);
  if (!rows.length) return { records: [], seenTitles: [] };

  const dataRows = rows.slice(1); // drop header
  const records = [];
  const seenTitles = new Set();

  for (const cells of dataRows) {
    const title = (cells[0] || '').replace(/﻿/g, '').trim();
    if (!title) continue; // trailing/blank rows
    seenTitles.add(title);

    const short = shortForTitle(title);
    if (!short) continue; // out-of-scope journal (e.g. ACS Omega)

    const fields = {};
    COLUMNS.forEach((key, i) => {
      if (key === 'journalName') return;
      fields[key] = cleanCell(cells[i]);
    });

    const record = {
      id: `${short}::${fields.submissionGroups}::${fields.manuscriptTypes}`,
      journal: short,
      code: JOURNALS[short].code,
      title: JOURNALS[short].title,
      batch: JOURNALS[short].batch,
      submissionGroup: fields.submissionGroups,
      manuscriptType: fields.manuscriptTypes,
      fields,
    };
    record.text = renderText(record);
    records.push(record);
  }
  return { records, seenTitles: [...seenTitles] };
}

module.exports = { parse, COLUMNS, LABELS };
