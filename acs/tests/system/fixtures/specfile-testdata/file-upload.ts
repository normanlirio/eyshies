/**
 * Test data for the "Sections - File Upload" suite.
 *
 * These are what the AI extractor pulls out of the fixture documents. Edit a
 * fixture and you must re-check them — they are assertions, not defaults.
 */

/** Fixture documents used by the File Upload specs. */
export const UPLOAD_FILES = {
  /** Valid manuscript. Has a title, abstract, two authors, one affiliation. */
  MANUSCRIPT: 'manuscript.docx',
  /** Same manuscript plus a Funding section naming two funders. */
  MANUSCRIPT_WITH_FUNDING: 'manuscript-funding.docx',
  /**
   * Declares a title and nothing else — no abstract, no authors, no funding.
   * Used to prove the extractor fills only what the document actually provides.
   */
  MANUSCRIPT_TITLE_ONLY: 'manuscript-title-only.docx',
  /**
   * A second, fully-populated manuscript with values that share nothing with
   * `manuscript.docx` — used to prove a re-upload really did refill the form
   * rather than leaving the first document's values in place.
   */
  MANUSCRIPT_ALT: 'manuscript-alt.docx',
  COVER_LETTER: 'coverletter.docx',
  /**
   * Two distinct Other-file documents. The platform rejects a file whose name
   * already exists on the submission ("Please rename or delete duplicate files
   * and try again."), so these must not reuse the cover letter's name.
   */
  OTHER_FILE_1: 'otherfile1.docx',
  OTHER_FILE_2: 'otherfile2.docx',
  /** Extension accepted by no upload field on the form. */
  INVALID_EXTENSION: 'invalid-file.png',
} as const;

/** Designation options offered for each file listed under Other Files. */
export const OTHER_FILE_DESIGNATIONS = {
  GRAPHIC: 'Graphic for manuscript',
  MANUSCRIPT_PDF: 'Manuscript PDF File',
  EDITORS_ONLY: 'Other files for Editors only',
  SI_PUBLICATION: 'Supporting Information for Publication',
  SI_REVIEW_ONLY: 'Supporting Information for Review Only',
} as const;

/** Every designation the dropdown offers, in the order the platform renders them. */
export const ALL_OTHER_FILE_DESIGNATIONS = [
  OTHER_FILE_DESIGNATIONS.GRAPHIC,
  OTHER_FILE_DESIGNATIONS.MANUSCRIPT_PDF,
  OTHER_FILE_DESIGNATIONS.EDITORS_ONLY,
  OTHER_FILE_DESIGNATIONS.SI_PUBLICATION,
  OTHER_FILE_DESIGNATIONS.SI_REVIEW_ONLY,
] as const;

/** What the extractor writes into Manuscript Information. */
export const EXTRACTED_MANUSCRIPT_INFO = {
  title: 'Organocatalytic Synthesis of Cyclopentanes',
  abstract:
    'A concise one-pot organocatalytic synthesis of substituted cyclopentanes is described.',
} as const;

/** What the extractor pulls out of `manuscript-alt.docx`. */
export const EXTRACTED_ALT_MANUSCRIPT = {
  title: 'Palladium-Catalysed Cross-Coupling of Aryl Boronates',
  abstract:
    'A robust palladium-catalysed protocol for the cross-coupling of sterically hindered aryl boronates is reported.',
  author: 'Priya Nair',
  correspondingAuthor: 'Marcus Oyelaran',
  funder: 'Japan Society for the Promotion of Science',
} as const;

/** The only value `manuscript-title-only.docx` gives the extractor to find. */
export const TITLE_ONLY_MANUSCRIPT_TITLE =
  'Photocatalytic Reduction of Aryl Halides';

/** What the extractor writes into Author Information. */
export const EXTRACTED_AUTHORS = {
  author: {
    fullName: 'Jordan Smith',
    role: 'Author',
  },
  correspondingAuthor: {
    fullName: 'Alex Rivera',
    firstName: 'Alex',
    lastName: 'Rivera',
    email: 'alex.rivera@stanford.edu',
    role: 'Corresponding Author',
    affiliation: {
      organization: 'Stanford University',
      department: 'Department of Chemistry',
      city: 'Stanford',
    },
  },
} as const;

/**
 * Funder names the extractor writes into Funding Information from
 * `manuscript-funding.docx`. The grant IDs in that document are deliberately
 * not asserted — the extractor fills the funder names only and leaves Grant ID
 * blank (confirmed live 2026-09-22).
 */
export const EXTRACTED_FUNDERS = [
  'National Science Foundation',
  'National Institutes of Health',
] as const;

/** Error copy shown when a field rejects the chosen file's extension. */
export const INVALID_FILETYPE_ERROR = '.png is not an allowed file type.';

/** Author-form field labels, used to read back the extractor's values. */
export const AUTHOR_FORM_FIELDS = {
  EMAIL: 'Email',
  FIRST_NAME: 'First or Given Name',
  LAST_NAME: 'Last or Family Name',
} as const;
