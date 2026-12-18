/**
 * ACS Submission Filler — data + selector config
 *
 * Values here mirror the Playwright test data in
 *   tests/system/fixtures/specfile-testdata/acs-es.ts
 * and the selectors mirror the page objects in
 *   tests/system/pages/submission/**
 *
 * Content scripts listed together in the manifest share one isolated-world
 * scope, so `filler.js` reads this global directly.
 */
globalThis.__ACS_FILLER = globalThis.__ACS_FILLER || {};

/** Selectors lifted verbatim from the page objects. Keep in sync with them. */
globalThis.__ACS_FILLER.SELECTORS = {
  section: '.form-fieldset',
  // Manuscript type (ManuscriptType.ts)
  multiselectWrapper: 'div.multiselect-wrapper',
  multiselectOption: '.multiselect__option, .multiselect-option',
  // Manuscript info (ManuscriptInfo.ts)
  manuscriptTitle: 'div[label="Manuscript Title"] textarea',
  abstract: 'div[label="Abstract"] textarea',
  // Radio forms (ManuscriptInfo.ts / DetailsComments.ts)
  fieldSet: '.radio-list__fieldset',
  radio: '.radio',
  // File upload (FileUpload.ts)
  formFile: '.form-file',
  fileInput: 'input[type="file"]',
  loaderAnimation: '.loader-animation',
  userFeedback: '.user-feedback',
  // Upload modal (Modal.ts)
  modalContent: '.modal__content',
  // Funding (FundingInfo.ts)
  fundingRow: '.funding-wrapper',
  funderInput: '.typeahead[name="funder"]',
  grantIdInput: '.input-field[name="grant"]',
  typeaheadItem: '.typeahead__item',
  // Details textarea (DetailsComments.ts)
  detailsTextarea: (label) => `div[label="${label}"] textarea`,
  // Review submission button (BaseManuscript)
};

/** docx files bundled with the extension (see manifest web_accessible_resources). */
globalThis.__ACS_FILLER.FILES = {
  manuscript: {
    path: 'files/manuscript.docx',
    name: 'manuscript.docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
  coverLetter: {
    path: 'files/coverletter.docx',
    name: 'coverletter.docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
};

/**
 * Per-journal submission profiles. Seeded with ACS ES / Article.
 * Add more journals or manuscript types by copying a profile and tweaking values.
 */
globalThis.__ACS_FILLER.PROFILES = {
  'acs-es': {
    label: 'ACS ES',
    manuscriptType: 'Article',
    title: 'Test Submission - ACS ES - Article',
    abstract:
      'Abstract for the test submission. This is a test abstract with sufficient content to meet requirements.',
    // Buttons match the visible text on the .form-file upload controls.
    uploads: [
      { file: 'manuscript', button: 'Add Manuscript File', hasMetadataModal: true },
      { file: 'coverLetter', button: 'Add Cover Letter', hasMetadataModal: false },
    ],
    // Corresponding author is filled first as the "New Author" form.
    authors: [
      {
        firstName: 'Alex',
        lastName: 'Rivera',
        email: 'alex@stu.dc.ph',
        role: 'Corresponding Author',
      },
      {
        firstName: 'Jordan',
        lastName: 'Smith',
        email: 'jordan@stu.dc.ph',
        role: 'Author',
      },
    ],
    // Funding rows — funder is a typeahead; typeAhead is the option text to click.
    funders: [
      {
        funder: 'National Science Foundation',
        typeAhead:
          'Center for Hierarchical Manufacturing, National Science Foundation',
        grantId: 'CHE-2345678',
      },
      {
        funder: 'National Institutes of Health',
        typeAhead: 'National Institutes of Health (NIH)',
        grantId: 'NIH-321235',
      },
    ],
    // Radio-button questions: [fieldset label, option label to click].
    radios: [
      // Manuscript-info radios (only fired when present on the page).
      // ['Cover Art Submission', 'No'],
    ],
    // Details & comments textareas keyed by their div[label] value.
    details: [
      // { label: 'Previous Submission Details', value: 'N/A' },
    ],
  },
};
