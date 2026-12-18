/**
 * ASM Submission Filler — data + selector config.
 *
 * ASM (asm-test.chronoshub.io) uses the same ChronosHub component library as ACS
 * (`.form-file` uploads, `.multiselect-wrapper` dropdowns) but wraps them in a
 * schema-driven `dynamic-form`. Fields are therefore located by their visible
 * label inside `.field-block--*field` wrappers rather than by fixed attributes.
 *
 * Content scripts listed together share one isolated-world scope, so `filler.js`
 * reads these globals directly.
 */
globalThis.__ASM_FILLER = globalThis.__ASM_FILLER || {};

globalThis.__ASM_FILLER.SELECTORS = {
  fieldset: '.form-fieldset',
  // A dynamic-form field wrapper, e.g. .field-block--dropdownfield
  fieldBlock: (kind) => `.field-block--${kind}`,
  fieldLabel: '.form-field-header__label, label',
  // Dropdown (multiselect)
  multiselectWrapper: '.multiselect-wrapper',
  multiselectOption: '.multiselect-option',
  // File upload (identical to ACS)
  formFile: '.form-file',
  formFileResult: '.form-file__result',
  loaderAnimation: '.loader-animation',
  userFeedback: '.user-feedback',
  modalContent: '.modal__content',
  // Keywords / Research Areas (both `.field-block--keywordsfield`): Keywords is
  // free text confirmed via this button, Research Areas is a typeahead pick.
  keywordsAddBtn: '.keywords__add-btn',
  typeaheadItem: '.typeahead__btn',
};

/** docx files bundled with the extension (see manifest web_accessible_resources). */
globalThis.__ASM_FILLER.FILES = {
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
 * Per-journal submission profiles. Seeded with asmam (ASM Animal Microbiology).
 * `fields` are matched by label prefix (case-insensitive); `uploads` by the
 * visible button text on the .form-file control.
 */
globalThis.__ASM_FILLER.PROFILES = {
  asmam: {
    label: 'ASM Animal Microbiology',
    manuscriptType: 'Research Article',
    // Single-line / multi-line text fields, matched by their field label.
    fields: [
      { label: 'Manuscript Title', kind: 'singlelinetextfield', value: 'ASM Test Submission - Automation' },
      {
        label: 'Abstract',
        kind: 'multilinetextfield',
        value: 'Test abstract with sufficient content to meet requirements.',
      },
      {
        label: 'Importance',
        kind: 'multilinetextfield',
        value: 'This work is important because it validates the automated submission flow.',
      },
    ],
    // Keywords: free text, added one at a time via the field's "+" button.
    keywords: ['microbiology', 'animal health', 'automation test'],
    // Research Areas: typeahead — each value must match an existing suggestion.
    researchAreas: ['Applied and Industrial Microbiology'],
    // Journal Section: dropdown, must match one of the field's own options.
    journalSection: 'Research Article',
    // Radio fields: matched by field label prefix + option text substring.
    radioFields: [
      { label: 'Conflict of Interest', option: 'No, the authors declare no conflict' },
      { label: 'Previously Submitted', option: 'No, this manuscript or a similar version has not been' },
      { label: 'Preprint Server', option: 'No' },
      { label: 'Would you like to post this manuscript to bioRxiv', option: 'No' },
    ],
    // Funding: Funder is a typeahead (must match an existing suggestion);
    // Grantee auto-picks the manuscript's first author.
    funding: { funder: 'National Institutes of Health (NIH)', grantId: 'R01-AI123456' },
    // Reviewers: name/email are randomly generated per entry (see filler.js);
    // organization is a typeahead (institution lookup) applied to each one.
    // count: 3 matches the field's own "at least three reviewers" guidance —
    // the first pre-existing entry plus two more via "Add Reviewer".
    reviewers: { count: 3, organization: 'University of Wales' },
    uploads: [
      // overrideWithFile: true — extract Title/Abstract/Author Information
      // from the manuscript file instead of filling them by hand.
      { button: 'Add Manuscript File', file: 'manuscript', hasMetadataModal: true, overrideWithFile: true },
      { button: 'Add Cover Letter', file: 'coverLetter', hasMetadataModal: true },
    ],
  },
  asmcr: {
    label: 'ASM Case Reports',
    manuscriptType: 'Case Report',
    fields: [
      { label: 'Manuscript Title', kind: 'singlelinetextfield', value: 'ASM Test Submission - Automation' },
      {
        label: 'Abstract',
        kind: 'multilinetextfield',
        value: 'Test abstract with sufficient content to meet requirements.',
      },
    ],
    keywords: ['case report', 'clinical microbiology', 'automation test'],
    researchAreas: ['Clinical Microbiology'],
    journalSection: 'Clinical Microbiology Case Reports',
    radioFields: [
      { label: 'Conflict of Interest', option: 'No, the authors declare no conflict' },
      { label: 'Previously Submitted', option: 'No, this manuscript or a similar version has not been' },
      { label: 'Preprint Server', option: 'No' },
      { label: 'Would you like to post this manuscript to bioRxiv', option: 'No' },
    ],
    funding: { funder: 'National Institutes of Health (NIH)', grantId: 'R01-AI123456' },
    reviewers: { count: 3, organization: 'University of Wales' },
    uploads: [
      // overrideWithFile: true — extract Title/Abstract/Author Information
      // from the manuscript file instead of filling them by hand.
      { button: 'Add Manuscript File', file: 'manuscript', hasMetadataModal: true, overrideWithFile: true },
      { button: 'Add Cover Letter', file: 'coverLetter', hasMetadataModal: true },
    ],
  },
};
