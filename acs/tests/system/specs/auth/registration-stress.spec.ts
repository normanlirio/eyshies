import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { expect, Page } from '@playwright/test';
import { test } from '../../fixtures/types/interfaces';
import { REGISTRATION_FIELDS } from '../../fixtures/config/registration-fields';
import { ORG_WARSAW } from '../../fixtures/config/organization';
import { EmailGenerator } from '../../utils/EmailGenerator';
import PageManager from '../../utils/PageManager';
import type { AcsIdPool } from '../../fixtures/types/acs-id-pool';
import { LOCKS } from '@/system/constants/test-locks';

// TEMPORARY — stress test for the "ACS SSO account creation returned failure
// status" errors seen on prod. Registers already-used ACS IDs (which should
// be blocked client-side) to see whether that check is ever inconsistent and
// lets a duplicate through to the account-creation call, and whether retrying
// the same ACS ID sometimes succeeds. Gated behind STRESS_TEST=1 so it never
// runs as part of the normal `auth` project in CI. Delete this file once the
// investigation is done.
//
// ALSO BLOCKED by the 2026-10-22 Auth0 migration: the in-app registration form
// it drives no longer exists — REGISTRATION_URL below now redirects to the
// IdP's login page. See the header of registration.spec.ts. Inert either way,
// since STRESS_TEST=1 is never set in CI.

const REGISTRATION_URL =
  'https://publishprep.acs.org/app/login?code=1000&state=register';
const POST_REGISTER_URL = 'https://publishprep.acs.org/app/login?code=1000';
const PASSWORD = process.env.PW!;

const RESULTS_DIR = 'network-captures';
const RESULTS_FILE = `${RESULTS_DIR}/registration-stress-results.json`;

const TOTAL_USERS = 25;
const TRIES_PER_USER = 3; // "retry with the same ACS ID" — includes the first attempt
const RETRY_DELAY_MS = 4000;

const SSO_FAILURE_PATTERN = /SSO account creation (returned failure status|failed)/i;

const emailGen = new EmailGenerator();

type Outcome =
  | 'success'
  | 'blocked_duplicate'
  | 'sso_failure'
  | 'other_reasonable_error'
  | 'unexpected_error';

interface AttemptResult {
  slot: number;
  try: number;
  acsId: string;
  outcome: Outcome;
  status?: number;
  checkExistsStatus?: number | 'no-response';
  message: string;
  timestamp: string;
  screenshot?: string;
}

const SCREENSHOTS_DIR = `${RESULTS_DIR}/registration-stress-screenshots`;

async function captureFailureScreenshot(
  page: Page,
  slot: number,
  attempt: number,
  outcome: Outcome,
): Promise<string | undefined> {
  try {
    mkdirSync(SCREENSHOTS_DIR, { recursive: true });
    const path = `${SCREENSHOTS_DIR}/slot${slot}-try${attempt}-${outcome}.png`;
    await page.screenshot({ path });
    return path;
  } catch {
    return undefined;
  }
}

function loadUsedAcsIds(): string[] {
  const files = [
    'tests/system/fixtures/auth/auth-account2-acsid.json',
    'tests/system/fixtures/auth/auth-account3-acsid.json',
  ];
  const ids: string[] = [];
  for (const file of files) {
    if (!existsSync(file)) continue;
    const data: AcsIdPool = JSON.parse(readFileSync(file, 'utf-8'));
    if (Array.isArray(data.accounts)) {
      ids.push(...data.accounts.map((account) => account.acsId));
    }
  }
  if (ids.length === 0) {
    throw new Error(
      '[registration-stress] no used ACS IDs found in fixtures — nothing to stress test against.',
    );
  }
  return [...new Set(ids)];
}

async function attemptRegistration(
  page: Page,
  pageManager: PageManager,
  acsId: string,
  slot: number,
  attempt: number,
): Promise<AttemptResult> {
  const base = {
    slot,
    try: attempt,
    acsId,
    timestamp: new Date().toISOString(),
  };

  try {
    await page.goto(REGISTRATION_URL);
    await pageManager.registrationPage.fillField(
      REGISTRATION_FIELDS.email,
      emailGen.one(),
    );

    const checkExistsResponse = page
      .waitForResponse(
        (r) => r.url().includes('checkuserexists') && r.url().includes(`user=${acsId}`),
        { timeout: 15000 },
      )
      .catch(() => null);

    await pageManager.registrationPage.fillField(REGISTRATION_FIELDS.acsId, acsId);
    const checkResponse = await checkExistsResponse;
    const checkExistsStatus: number | 'no-response' = checkResponse
      ? checkResponse.status()
      : 'no-response';

    // 200 = ACS ID already exists → the client blocks submission before it ever
    // reaches account creation. That's the "reasonable" outcome for a used ID.
    if (checkExistsStatus === 200) {
      return {
        ...base,
        outcome: 'blocked_duplicate',
        checkExistsStatus,
        message: 'ACS ID already registered — blocked by client-side duplicate check.',
        screenshot: await captureFailureScreenshot(page, slot, attempt, 'blocked_duplicate'),
      };
    }

    await pageManager.registrationPage.fillPasswordFields(PASSWORD);
    await pageManager.registrationPage.fillField(REGISTRATION_FIELDS.firstName, 'Automation');
    await pageManager.registrationPage.fillField(REGISTRATION_FIELDS.lastName, 'QA');
    await pageManager.registrationPage.selectOrganization(
      REGISTRATION_FIELDS.organization,
      ORG_WARSAW[0].affiliate[0],
    );

    await expect(
      pageManager.registrationPage.getField(REGISTRATION_FIELDS.city),
    ).toBeDisabled({ timeout: 60000 });
    await page.waitForTimeout(2000);

    const [createUserResponse] = await Promise.all([
      page
        .waitForResponse((r) => r.url().includes('usermanagement/user/createuser'), {
          timeout: 60000,
        })
        .catch(() => null),
      pageManager.registrationPage.clickRegister(),
    ]);

    if (!createUserResponse) {
      // The duplicate-ID check can resolve slower than our 15s listener window —
      // if its banner shows up late, submission was blocked client-side after
      // all, it's just not the fast path. That's still a reasonable outcome,
      // not an automation failure.
      const lateDuplicateNotice = await page
        .getByText(/already in use/i)
        .isVisible()
        .catch(() => false);
      return {
        ...base,
        outcome: lateDuplicateNotice ? 'blocked_duplicate' : 'unexpected_error',
        checkExistsStatus,
        message: lateDuplicateNotice
          ? 'ACS ID already registered — duplicate check resolved after the response listener window, blocked submission before createuser.'
          : 'createuser request never fired within timeout.',
        screenshot: await captureFailureScreenshot(
          page,
          slot,
          attempt,
          lateDuplicateNotice ? 'blocked_duplicate' : 'unexpected_error',
        ),
      };
    }

    let body: unknown;
    try {
      body = await createUserResponse.json();
    } catch {
      body = await createUserResponse.text().catch(() => '');
    }
    const bodyText = typeof body === 'string' ? body : JSON.stringify(body);

    if (SSO_FAILURE_PATTERN.test(bodyText)) {
      return {
        ...base,
        outcome: 'sso_failure',
        status: createUserResponse.status(),
        checkExistsStatus,
        message: bodyText,
        screenshot: await captureFailureScreenshot(page, slot, attempt, 'sso_failure'),
      };
    }

    if (createUserResponse.ok()) {
      const navigated = await page
        .waitForURL(`${POST_REGISTER_URL}**`, { timeout: 15000 })
        .then(() => true)
        .catch(() => false);
      const outcome: Outcome = navigated ? 'success' : 'unexpected_error';
      return {
        ...base,
        outcome,
        status: createUserResponse.status(),
        checkExistsStatus,
        message: navigated
          ? 'Registered successfully.'
          : `createuser returned ${createUserResponse.status()} but page never reached ${POST_REGISTER_URL}.`,
        screenshot: navigated
          ? undefined
          : await captureFailureScreenshot(page, slot, attempt, outcome),
      };
    }

    return {
      ...base,
      outcome: 'other_reasonable_error',
      status: createUserResponse.status(),
      checkExistsStatus,
      message: bodyText,
      screenshot: await captureFailureScreenshot(page, slot, attempt, 'other_reasonable_error'),
    };
  } catch (error) {
    return {
      ...base,
      outcome: 'unexpected_error',
      message: String(error),
      screenshot: await captureFailureScreenshot(page, slot, attempt, 'unexpected_error'),
    };
  }
}

function summarize(results: AttemptResult[]) {
  const summary = {
    total: results.length,
    success: 0,
    blockedDuplicate: 0,
    ssoFailure: 0,
    otherReasonableError: 0,
    unexpectedErrors: 0,
  };
  for (const r of results) {
    if (r.outcome === 'success') summary.success++;
    else if (r.outcome === 'blocked_duplicate') summary.blockedDuplicate++;
    else if (r.outcome === 'sso_failure') summary.ssoFailure++;
    else if (r.outcome === 'other_reasonable_error') summary.otherReasonableError++;
    else summary.unexpectedErrors++;
  }
  return summary;
}

function saveResults(
  results: AttemptResult[],
  summary: ReturnType<typeof summarize>,
): void {
  mkdirSync(RESULTS_DIR, { recursive: true });
  const ssoFailures = results.filter((r) => r.outcome === 'sso_failure');
  writeFileSync(
    RESULTS_FILE,
    JSON.stringify(
      { generatedAt: new Date().toISOString(), summary, results, ssoFailures },
      null,
      2,
    ),
  );
  console.log(
    `[registration-stress] results saved to ${RESULTS_FILE} (${ssoFailures.length} SSO failure(s) triggered)`,
  );
}

test.describe('Registration stress test - duplicate ACS IDs', { lock: LOCKS.ACS_IDP }, () => {
  test.setTimeout(60 * 60 * 1000); // 25 users x up to 3 retries against a slow backend

  // PARKED — this measures a defect in a form that no longer exists.
  //
  // The whole premise is the OLD in-app register form's duplicate-ACS-ID race:
  // its `checkuserexists` pre-check fired on blur and the frontend didn't wait
  // for it, so clicking Register first let a duplicate reach `createuser`,
  // which answered "SSO account creation failed". None of that survives the
  // 2026-10-22 Auth0 migration — registration moved to ACS's own signup site
  // (`AcsSignUpPage`), where the duplicate check is server-side and submitting
  // early is simply re-checked rather than being a silent no-op.
  //
  // So there is nothing to port: re-measuring this means first establishing
  // whether the new form has a race at all, which is a fresh investigation,
  // not a fix. Parked rather than deleted because the baseline numbers and the
  // methodology are still the reference — see
  // tests/system/reports/registration-sso-failure-investigation.md.
  //
  // `test.fixme`, not `test.fail`: every step here would TIME OUT on a locator
  // that will never mount, and test.fail only absorbs a test that throws.
  // The STRESS_TEST=1 gate it used to carry is now redundant.
  test.fixme('Registering with already-used ACS IDs succeeds or fails with a reasonable error', async ({
    pageManager,
  }) => {
    const page = pageManager.getPage();
    const usedIds = loadUsedAcsIds();
    const results: AttemptResult[] = [];

    for (let slot = 1; slot <= TOTAL_USERS; slot++) {
      const acsId = usedIds[(slot - 1) % usedIds.length];
      let slotDone = false;

      for (let attempt = 1; attempt <= TRIES_PER_USER && !slotDone; attempt++) {
        const result = await attemptRegistration(page, pageManager, acsId, slot, attempt);
        results.push(result);

        console.log(
          `[registration-stress] slot ${slot}/${TOTAL_USERS} try ${attempt}/${TRIES_PER_USER} acsId=${acsId} → ${result.outcome}`,
        );

        if (result.outcome === 'sso_failure') {
          console.warn(
            `[registration-stress] ★ TRIGGERED SSO FAILURE ★ slot ${slot} try ${attempt} acsId=${acsId}: ${result.message}`,
          );
        }

        if (result.outcome === 'success') {
          slotDone = true;
        } else if (attempt < TRIES_PER_USER) {
          await page.waitForTimeout(RETRY_DELAY_MS);
        }
      }
    }

    const summary = summarize(results);
    saveResults(results, summary);
    console.log('[registration-stress] summary:', JSON.stringify(summary, null, 2));

    expect(
      summary.unexpectedErrors,
      `[registration-stress] ${summary.unexpectedErrors} attempt(s) hit an unexpected/unclassified error — see ${RESULTS_FILE}`,
    ).toBe(0);
  });
});
