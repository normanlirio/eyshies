import { RadioFormQuestion } from '../types/types';

/**
 * Every question the Details & Comments section can render, by its on-screen
 * label. Page objects scope a field by this label and `ACSTestHelper`
 * .fillDetailsComments() maps its config keys onto it, so the strings live here
 * once rather than being re-typed at each call site.
 */
export const DETAILS_QUESTIONS = {
  OPEN_ACCESS_MANDATES: 'Open Access Mandates',
  // Conditional: only mounts once Open Access Mandates is answered "Yes".
  CHARGE_PAYMENT: 'Open Access Publication Charge Payment',
  CONFLICT_OF_INTEREST: 'Conflict of Interest',
  NATURE_OF_COMPETING_INTEREST: 'Nature of Competing Interest',
  PREVIOUS_SUBMISSION: 'Previous Submission to This Journal',
  // Conditional: only mounts once Previous Submission is answered "Yes".
  PREVIOUS_SUBMISSION_DETAILS: 'Previous Submission Details',
} as const;

/** The two answers every yes/no question in this section offers. */
export const DETAILS_ANSWERS = {
  YES: 'Yes',
  NO: 'No',
} as const;

/**
 * Additions and Corrections, Editorial
 */
export const DETAILS_COMMENTS_SET1: RadioFormQuestion[] = [
  {
    parentField: DETAILS_QUESTIONS.OPEN_ACCESS_MANDATES,
    options: [DETAILS_ANSWERS.YES, DETAILS_ANSWERS.NO],
  },
  {
    parentField: DETAILS_QUESTIONS.CHARGE_PAYMENT,
    options: [
      'I plan to submit a request for support through an institutional open access agreement.',
      'I plan to pay with grant funding associated with this manuscript.',
      'I plan to pay with discretionary funding.',
      'I plan to accept a twelve-month embargo period, which my funder mandate allows in exceptions.',
    ],
  },
  {
    parentField: DETAILS_QUESTIONS.PREVIOUS_SUBMISSION,
    options: [DETAILS_ANSWERS.YES, DETAILS_ANSWERS.NO],
  },
  {
    parentField: DETAILS_QUESTIONS.PREVIOUS_SUBMISSION_DETAILS,
    options: ['Automated Text'],
  },
];

/**
 * Correspondence/Rebuttal, Viewpoint, Spotlight
 */
export const DETAILS_COMMENTS_SET2: RadioFormQuestion[] = [
  {
    parentField: DETAILS_QUESTIONS.OPEN_ACCESS_MANDATES,
    options: [DETAILS_ANSWERS.YES, DETAILS_ANSWERS.NO],
  },
  {
    parentField: DETAILS_QUESTIONS.CHARGE_PAYMENT,
    options: [
      'I plan to submit a request for support through an institutional open access agreement.',
      'I plan to pay with grant funding associated with this manuscript.',
      'I plan to pay with discretionary funding.',
      'I plan to accept a twelve-month embargo period, which my funder mandate allows in exceptions.',
    ],
  },
  {
    parentField: DETAILS_QUESTIONS.CONFLICT_OF_INTEREST,
    options: [DETAILS_ANSWERS.YES, DETAILS_ANSWERS.NO],
  },
  {
    parentField: DETAILS_QUESTIONS.NATURE_OF_COMPETING_INTEREST,
    options: ['Automated Text'],
  },
  {
    parentField: DETAILS_QUESTIONS.PREVIOUS_SUBMISSION,
    options: [DETAILS_ANSWERS.YES, DETAILS_ANSWERS.NO],
  },
  {
    parentField: DETAILS_QUESTIONS.PREVIOUS_SUBMISSION_DETAILS,
    options: ['Automated Text'],
  },
];

/**
 * Letter to the Editor
 */
export const DETAILS_COMMENTS_SET3: RadioFormQuestion[] = [
  {
    parentField: DETAILS_QUESTIONS.OPEN_ACCESS_MANDATES,
    options: [DETAILS_ANSWERS.YES, DETAILS_ANSWERS.NO],
  },
  {
    parentField: DETAILS_QUESTIONS.CHARGE_PAYMENT,
    options: [
      'I plan to submit a request for support through an institutional open access agreement.',
      'I plan to pay with grant funding associated with this manuscript.',
      'I plan to pay with discretionary funding.',
      'I plan to accept a twelve-month embargo period, which my funder mandate allows in exceptions.',
    ],
  },
  {
    parentField: DETAILS_QUESTIONS.CONFLICT_OF_INTEREST,
    options: [DETAILS_ANSWERS.YES, DETAILS_ANSWERS.NO],
  },
  {
    parentField: DETAILS_QUESTIONS.NATURE_OF_COMPETING_INTEREST,
    options: ['Automated Text'],
  },
];
