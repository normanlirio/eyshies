export enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3,
}

export enum ManuscriptTableHeaders {
  AWAITING_SUBMISSION = 'Awaiting Submission',
  UNDER_CONSIDERATION = 'Under Consideration',
  DECISION_MANE = 'Decision Made',
  PREPARING_TO_PUBLISH = 'Preparing to Publish',
  PUBLISHED = 'Published',
}

export enum ManuscriptTypeEnum {
  // Complete Standard Fields
  ARTICLE = 'Article',
  COMMENT = 'Comment',
  COMMUNICATION = 'Communication',
  CORRESPONDENCE = 'Correspondence',
  CORRESPONDENCE_REBUTTAL = 'Correspondence/Rebuttal',
  FEATURE = 'Feature',
  LETTER = 'Letter',
  NOTE = 'Note',
  PERSPECTIVE = 'Perspective',
  POLICY_ANALYSIS = 'Policy Analysis',
  REVIEW = 'Review',
  SPECIAL_ISSUE_PREFACE = 'Special Issue Preface',

  // Basic Fields
  ADDITIONS_AND_CORRECTIONS = 'Additions and Corrections',
  EDITORIAL = 'Editorial',
  LETTER_TO_EDITOR = 'Letter to the Editor',
  SPOTLIGHT = 'Spotlight',
  VIEWPOINT = 'Viewpoint',

  // Minimal Fields
  PROPOSAL = 'Proposal',
}

export enum AuthorInfoRowsActions {
  EDIT,
  DELETE,
}

export enum ModalActions {
  CONFIRM = 'Confirm',
  CANCEL = 'Cancel',
  // The dashboard's delete-draft confirmation commits with "Delete", NOT
  // "Confirm" — confirmed live 2026-10-27.
  DELETE = 'Delete',
  CONTINUE = 'Continue',
  // The two branches of the "How would you like to fill in the form?" modal,
  // shown when a manuscript is uploaded over a form that already holds data.
  JUST_UPLOAD = 'Upload file only',
  OVERRIDE_WITH_FILE = 'Override manuscript data with file',
}

export enum TestStatus {
  FAILED = 'failed',
  PASSED = 'passed',
}

export enum URLTypes {
  JOURNAL = 'https://api-platform-preprod.chronoshub.io/Core/Publications/publications/form/acs/',
  EDITOR = 'https://api-platform-preprod.chronoshub.io/Core/JournalManagement/UserJournal/',
}
