// Test data for the Funding Information section (regression suite).
// Mapped live on ACS-ES / Additions and Corrections, 2026-09-28.
import {
  FUNDING_INFO,
  MANUSCRIPT_KEYWORDS,
} from '@fixtures/specfile-testdata/acs-es';

/** The two funders as typed: the text to type plus the option to click. */
export const [FUNDER_1, FUNDER_2] = MANUSCRIPT_KEYWORDS.fundingInfo;

/**
 * The same two funders as the form holds them once picked — the typeahead
 * replaces what was typed with the registry entry's full name.
 */
export const RESOLVED_FUNDERS = FUNDING_INFO;

/**
 * Blocking validation copy. Only rendered once Review Submission flags it, so
 * always assert on the visible node.
 */
export const FUNDING_ERRORS = {
  DUPLICATE_GRANT: 'This grant is a duplicate.',
} as const;

/**
 * A grant ID deliberately repeated across two rows, and the one that replaces
 * it to clear the duplicate. A grant ID is NOT unique on its own — the check is
 * keyed on the funder AND the grant together, so these only collide while both
 * rows share a funder (see the gotcha in acs/CLAUDE.md).
 */
export const REPEATED_GRANT_ID = 'ACS-QA-0001';
export const UNIQUE_GRANT_ID = 'ACS-QA-0002';
