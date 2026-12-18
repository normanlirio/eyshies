import { ManuscriptTypeEnum } from '@fixtures/types/enums';
import { ORG_WARSAW } from '@fixtures/config/organization';

export const AUTHOR_FIELDS = {
  EMAIL: 'Email',
  FIRST_NAME: 'First or Given Name',
  LAST_NAME: 'Last or Family Name',
} as const;

export const AUTHOR_ROLES = {
  AUTHOR: 'Author',
  CORRESPONDING: 'Corresponding Author',
} as const;

export const AUTHOR_ERRORS = {
  EMAIL_REQUIRED: 'Enter an email',
  FIRST_NAME_REQUIRED: 'Enter First or Given Name',
  LAST_NAME_REQUIRED: 'Enter Last or Family Name',
  AFFILIATION_REQUIRED: 'You must add at least 1 affiliation',
  EMAIL_DUPLICATE: 'That email is already used',
  // Inline format error shown on Save when the email has an "@" but a
  // missing/blank domain (e.g. `asdasd@`). Captured live 2026-07-15.
  EMAIL_INVALID_FORMAT: 'Enter a valid email',
  // Shown when a First/Last name contains characters the platform treats as
  // "special" (digits count). The copy embeds BOTH field labels, so any locator
  // that filters .form__field by a name label is ambiguous while this error is
  // visible — name tests must exercise one field at a time. Captured live 2026-07-14.
  NAME_SPECIAL_CHARS:
    'Name cannot include special characters. If this author only has one name, enter an asterisk (*) into the "First or Given Name" field and the single name into the "Last or Family Name" field.',
  // Legal-approved OFAC sanctions copy shown when an author email resolves to a
  // comprehensively sanctioned country (North Korea / .kp). Verified on prep 2026-07-07.
  EMAIL_OFAC_BLOCKED:
    'Your submission cannot be processed. ACS is required to comply with U.S. economic sanctions administered by the Office of Foreign Assets Control (OFAC) and may not provide publishing services where any author or submitting party is a sanctioned person, is affiliated with a sanctioned person or entity, or is an instrumentality of the government of a comprehensively sanctioned country.',
  // Section-level validation shown once an author list has been saved with no
  // Corresponding Author on it yet. Disappears once one author is given the
  // Corresponding Author role and saved. Captured live 2026-08-06.
  CORRESPONDING_AUTHOR_REQUIRED:
    'There must be at least one Corresponding Author - The Corresponding Author is the primary point of contact during submission and review',
} as const;

// Distinctive substring of the OFAC copy — used for resilient (whitespace-agnostic)
// assertions across the many domain variants below.
export const OFAC_MESSAGE_FRAGMENT = 'Office of Foreign Assets Control (OFAC)';

// North Korea (.kp) email domains that MUST be blocked at Author Information.
// Covers: bare TLD, casing, subdomains, and real NK second-level domains.
export const OFAC_BLOCKED_EMAILS = [
  'author@university.kp',
  'AUTHOR@UNIVERSITY.KP', // uppercase
  'author@Uni.Kp', // mixed case
  'author@mail.uni.kp', // subdomain before .kp
  'author@uni.edu.kp', // NK second-level domain
  'author@uni.gov.kp', // NK second-level domain
  'author@uni.com.kp', // NK second-level domain
  'author@uni.kp ', // trailing whitespace (must be trimmed)
  ' author@uni.kp', // leading whitespace (must be trimmed)
] as const;

// The canonical bare-TLD .kp email used by the single-author OFAC block tests
// (the list above is for the domain-variant coverage test). Same value as
// OFAC_BLOCKED_EMAILS[0], named for readability at the call sites.
export const OFAC_KP_EMAIL = OFAC_BLOCKED_EMAILS[0];

// Look-alike domains that contain "kp" but are NOT the .kp TLD — these MUST be
// allowed (false-positive guards; blocking any of these would be a real incident).
export const OFAC_ALLOWED_EMAILS = [
  'ofac.guard.1@kpmg.com', // contains "kp", not a .kp TLD
  'ofac.guard.2@company.kp.com', // .kp in the middle, not the TLD
  'ofac.guard.3@nkp.org', // "kp" inside the label
  'ofac.guard.4@my.kpi.io', // "kp" inside the label
  'ofac.guard.5@kp.com', // "kp" as SLD, not the TLD
  'ofac.guard.6@normal.com', // plain control
] as const;

// Manuscript file whose corresponding author (MANUSCRIPT_KEYWORDS.correspondingAuthor,
// "Alex Rivera") carries a North Korea (.kp) email. Built from `manuscript.docx` with
// the corresponding-author email swapped to `alex.rivera@university.kp`. Used to verify
// the OFAC block also fires on an author pre-populated by the AI extractor.
export const OFAC_KP_MANUSCRIPT = 'manuscript-kp.docx';

// A name value the platform rejects as containing special characters. Digits
// alone are enough to trip the validation (confirmed live 2026-07-14).
export const INVALID_NAME_INPUT = 'John123';

// The Email field is a search-to-add combobox: on blur it queries this endpoint
// to find an existing user. A known email returns 200 and auto-fills the name
// fields; an unknown (but well-formed) email returns 400 "User not found", after
// which the submitter fills the name fields manually. Endpoint fragment used to
// match the lookup response. Confirmed live 2026-07-15.
export const EMAIL_SEARCH_ENDPOINT = 'users/search/email';

// A registered author on prep whose email lookup returns 200 and auto-fills the
// First/Last name fields from the matched profile. Confirmed live 2026-07-15.
export const EXISTING_AUTHOR = {
  email: 'alex.rivera@stanford.edu',
  firstName: 'Alex',
  lastName: 'Rivera',
} as const;

// A malformed email that trips the inline "Enter a valid email" format error on
// Save — an "@" followed by a missing domain. (Values without an "@" or with a
// domain-like part, e.g. `plaintext` / `abc@def`, do NOT show this inline error;
// they silently fail the save instead.) One format is enough: a second Save on
// the same author form navigates away to the dashboard, so the format check
// can't be looped on one form. Confirmed live 2026-07-15.
export const INVALID_EMAIL_INPUT = 'asdasd@';

export const REGRESSION_MANUSCRIPT_TYPE = ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS;

export const AFFILIATES = ORG_WARSAW[0].affiliate;
