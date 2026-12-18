import { Page, Response } from '@playwright/test';
import { TIMEOUTS } from '../constants/test-timeouts';
import { logger } from '../utils/logger.instance';

/** The submit call. Its response carries the new publication's id. */
const SUBMIT_URL_FRAGMENT = 'publications?userId';

/** A GUID exactly as the platform formats one, e.g. 21ED4DD5-F5CA-…-82A5E45A7B93. */
const GUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/**
 * Pulls the new publication's id out of the submit call's response body.
 *
 * The id is read by SHAPE rather than by key name: it is the first GUID in the
 * body. That is deliberate — the admin Submission Tools lookup is the only
 * consumer, a publication id is the only GUID the submit response carries, and
 * keying on a field name would turn a harmless rename in the API into a red
 * suite. The raw body is attached to the test either way, so a shape change is
 * still visible in the report.
 *
 * Note a DRAFT guid is not a publication id — the Submission Tools lookup
 * rejects one with "No submission found with ID" (confirmed live 2026-10-21) —
 * so this must read the SUBMIT response, never the draft endpoints.
 *
 * @param body - the submit response body, as text
 */
export function extractPublicationId(body: string): string {
  const match = GUID.exec(body);
  if (!match) {
    throw new Error(
      'No publication id (GUID) in the submission response. Body was: ' +
        body.slice(0, 500),
    );
  }
  return match[0];
}

/**
 * Arms a waiter for the submit call BEFORE the manuscript is submitted, and
 * resolves to its response body once it lands.
 *
 * Must be called before clicking Submit — a response that arrives before the
 * waiter is armed is not seen.
 */
export function capturePublicationId(page: Page): Promise<string> {
  logger.action('Watching for the submit response to read the publication id');

  return page
    .waitForResponse(
      (response: Response) =>
        response.request().method() === 'POST' &&
        response.url().includes(SUBMIT_URL_FRAGMENT),
      { timeout: TIMEOUTS.SUBMISSION_COMPLETE },
    )
    .then(async (response) => {
      const body = await response.text();
      logger.info(`Submit responded ${response.status()}: ${body.slice(0, 500)}`);
      return body;
    });
}
