// Test data for the affiliation modal (regression suite).

// Required-field validation copy shown when the affiliation form is submitted
// empty (click "Add" with nothing filled). Only Organization, Country, and City
// surface an error — Zip/Postal Code and State carry the `field--required` class
// but do NOT block an empty submit. Captured live 2026-07-27.
export const AFFILIATION_ERRORS = {
  ORGANIZATION_REQUIRED: 'You must add an organization',
  COUNTRY_REQUIRED: 'You must add a country',
  CITY_REQUIRED: 'You must add a city',
} as const;

// An organization the system does not recognize. Typing it into the affiliation
// typeahead shows a fallback notice and still lets the entry be saved as the
// author's organization. Distinctive fragment kept short for a resilient assert.
export const UNKNOWN_ORGANIZATION = 'Zzxq Nonexistent Institute 9987';
export const UNKNOWN_ORG_MESSAGE = 'We could not identify your organization';

// The affiliation modal's Department field is capped at 300 characters.
export const DEPARTMENT_MAX_LENGTH = 300;

// A realistic, valid department name of exactly 300 characters.
export const DEPARTMENT_300_CHARS =
  'Department of Advanced Molecular and Environmental Research Sciences '
    .repeat(6)
    .slice(0, DEPARTMENT_MAX_LENGTH);

// A department string longer than the cap — used to verify the input truncates
// to the 300-character limit.
export const DEPARTMENT_OVERLONG = 'X'.repeat(DEPARTMENT_MAX_LENGTH + 50);

// Known organizations that carry a Zip/Postal Code in the org directory. Selecting
// any of these in the affiliation typeahead must auto-populate (and lock) the
// Zip / Postal Code field. Sourced from TEST_BACKLOG.md "Organizations have zip
// codes". The DOM label carries spaces around the slash ("Zip / Postal Code").
// Each entry carries its own Test Case ID from ACS_Test_Cases_Documentation.csv,
// because the spec generates one test per organization — see the traceability
// tags section in acs/CLAUDE.md.
export const ORGS_WITH_ZIP_CODE = [
  { tc: 'TC_104', name: 'Dr Ernst Kole' },
  { tc: 'TC_105', name: 'Glas Trosch Holding AG' },
  { tc: 'TC_106', name: 'Doctor A A Mirza' },
  { tc: 'TC_107', name: 'ESS Ecology' },
] as const;

// The mirror case: organizations the directory has NO postal code for. Selecting
// one still fills (and locks) City/Country/State, but the Zip / Postal Code field
// stays empty and stays EDITABLE so the author can type it in by hand.
// "University of New South Wales" is the Oatley, AU record — verified live
// 2026-09-01: it has no zip, while every child record (…Medical Society, …3DXLab,
// …Faculty of Science) does. Pick the exact-name entry, not a child, in the
// typeahead.
export const ORGS_WITHOUT_ZIP_CODE = [
  { tc: 'TC_108', name: 'US Army Europe Headquarters' },
] as const;

// A postal code typed by hand into the unlocked Zip field for an organization the
// directory has no zip for.
export const MANUAL_ZIP_CODE = '2052';

// The affiliation modal's Zip/Postal Code field label, exactly as rendered in the
// DOM (spaces around the slash). Used to locate the field by its form-group text.
export const ZIP_POSTAL_CODE_LABEL = 'Zip / Postal Code';
