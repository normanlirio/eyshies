// Test data for the Details & Comments section (regression suite).
// Mapped live on ACS-ES / Additions and Corrections, 2026-09-28.
//
// The question labels and the Yes/No answers are NOT redefined here — they are
// the same strings the submission configs and ACSTestHelper already use, so
// they live once in the shared section fixture.
import {
  DETAILS_ANSWERS,
  DETAILS_QUESTIONS,
} from '@fixtures/section-testdata/details-comments';

/**
 * Blocking validation copy. Pre-rendered hidden on every question in this
 * section and only made visible by Review Submission, so always assert on the
 * visible node — matching the text alone passes against the hidden one.
 */
export const DETAILS_ERRORS = {
  REQUIRED: 'Required',
} as const;

/** How a conditional field renders once its parent question mounts it. */
export type RevealedFieldKind = 'radioGroup' | 'textarea';

/**
 * The two fields ACS-ES mounts only after its parent question is answered a
 * particular way — answering the other way removes them from the DOM again.
 * Each entry carries its own Test Case ID because the spec generates one test
 * per field; see the traceability tags section in acs/CLAUDE.md.
 */
export const CONDITIONAL_DETAILS_FIELDS: ReadonlyArray<{
  tc: string;
  question: string;
  showsOn: string;
  hidesOn: string;
  revealed: string;
  revealedAs: RevealedFieldKind;
}> = [
  {
    tc: 'TC_117',
    question: DETAILS_QUESTIONS.OPEN_ACCESS_MANDATES,
    showsOn: DETAILS_ANSWERS.YES,
    hidesOn: DETAILS_ANSWERS.NO,
    revealed: DETAILS_QUESTIONS.CHARGE_PAYMENT,
    revealedAs: 'radioGroup',
  },
  {
    tc: 'TC_118',
    question: DETAILS_QUESTIONS.PREVIOUS_SUBMISSION,
    showsOn: DETAILS_ANSWERS.YES,
    hidesOn: DETAILS_ANSWERS.NO,
    revealed: DETAILS_QUESTIONS.PREVIOUS_SUBMISSION_DETAILS,
    revealedAs: 'textarea',
  },
];
