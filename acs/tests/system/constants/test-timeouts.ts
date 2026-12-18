/**
 * Centralized timeout configurations for ACS test suites
 * All timeouts are in milliseconds
 */

export const TIMEOUTS = {
  // Element visibility timeouts
  SECTION_VISIBILITY: 10_000,
  ELEMENT_VISIBLE: 5_000,

  // Form submission timeouts
  SUBMISSION_COMPLETE: 180_000,
  API_RESPONSE: 30_000,
  DRAFT_API: 60_000,

  // File upload timeouts
  FILE_UPLOAD: 120_000,
  UPLOAD_COMPLETE: 180_000,
  FILE_UPLOAD_PROGRESS: 600_000, // large files can take up to 10 min

  // Navigation timeouts
  PAGE_LOAD: 30_000,
  NAVIGATION: 15_000,

  // Ingestion / Scholar1 tests (manuscript must propagate through external system)
  INGESTION: 500_000,

  // Workflow unsubmit — loops over all 8 journals, each needing a full S1 login cycle
  WORKFLOW_UNSUBMIT: 600_000,

  // Workflow reject — same loop pattern as unsubmit
  WORKFLOW_REJECT: 600_000,

  // Small internal waits
  ANALYTICS: 5_000,   // optional analytics network call
  DOM_UPDATE: 500,    // brief pause for DOM to settle after async updates
  INITIAL_WAIT: 2_000,

  // Default timeout
  DEFAULT: 30_000,
} as const;

export const RETRY_OPTIONS = {
  MAX_RETRIES: 3,
  RETRY_DELAY: 1000,
  BACKOFF_MULTIPLIER: 1.5,
} as const;

export const TEST_PRIORITIES = {
  CRITICAL: ['@critical', '@smoke'],
  HIGH: ['@high', '@regression'],
  MEDIUM: ['@medium'],
  LOW: ['@low'],
} as const;
