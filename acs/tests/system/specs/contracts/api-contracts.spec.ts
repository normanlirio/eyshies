/**
 * API contract regression — the cheap half of "event-replay".
 *
 * Records what each watched endpoint RETURNS (status + type skeleton, never
 * values) and compares it against a committed baseline. A changed contract is
 * reported as a diff naming the JSON path, rather than surfacing days later as
 * a locator timeout in an unrelated spec.
 *
 * Nightly cost: one GET per endpoint, a few seconds total, no mutations.
 *
 * To accept a deliberate change:
 *   npm run test:contracts:update
 * then commit the regenerated baseline — the diff in review IS the record of
 * what the platform changed.
 */
import { existsSync, readFileSync, statSync, writeFileSync } from 'fs';
import { test, expect, chromium } from '@playwright/test';
import {
  CONTRACT_ENDPOINTS,
  type ContractEndpoint,
} from '@/system/fixtures/config/api-contracts';
import {
  diffContract,
  shapeOf,
  type EndpointContract,
} from '@/system/utils/json-shape';
import { logger } from '@/system/utils/logger.instance';

const BASELINE_PATH = 'tests/system/fixtures/data/api-contracts.baseline.json';
const UPDATING = process.env.UPDATE_CONTRACTS === '1';

/**
 * Storage states to try for the endpoints that 401 without a session, best
 * first. A state reset to `{}` by globalTeardown is useless, so pick by size
 * rather than existence — an empty one would capture a 401 and quietly record
 * that as the contract.
 */
const AUTH_STATES = [
  'tests/system/fixtures/auth/auth-explore.json',
  'tests/system/fixtures/auth/auth.json',
  'tests/system/fixtures/auth/auth-account2.json',
  'tests/system/fixtures/auth/auth-account3.json',
];

function usableAuthState(): string | null {
  return (
    AUTH_STATES.find((p) => existsSync(p) && statSync(p).size > 100) ?? null
  );
}

type Baseline = Record<string, EndpointContract & { why: string }>;

function readBaseline(): Baseline {
  if (!existsSync(BASELINE_PATH)) return {};
  try {
    return JSON.parse(readFileSync(BASELINE_PATH, 'utf-8')) as Baseline;
  } catch (error) {
    // A corrupt baseline must not be silently rewritten — that would throw away
    // the only record of what the contracts used to be.
    throw new Error(
      `${BASELINE_PATH} is not valid JSON. Fix or delete it deliberately; ` +
        `do not let a run regenerate it by accident. ${String(error)}`,
    );
  }
}

/**
 * Fetches one endpoint and reduces it to a contract.
 *
 * A non-JSON body is recorded as such rather than throwing: "this used to be
 * JSON and now is not" is itself a contract change worth catching.
 */
async function capture(
  request: import('@playwright/test').APIRequestContext,
  endpoint: ContractEndpoint,
): Promise<EndpointContract> {
  const response = await request.get(endpoint.url, { timeout: 30_000 });
  const body = await response.text();

  let shape;
  try {
    shape = shapeOf(JSON.parse(body));
  } catch {
    shape = body.trim() === '' ? 'empty-body' : 'non-json-body';
  }

  return { status: response.status(), shape };
}

/**
 * Captures an endpoint by loading the app page that calls it and reading the
 * response the app itself received. Slower than a direct GET, and the only way
 * to see an api-platform contract at all — see `viaBrowser`.
 */
async function captureViaBrowser(
  endpoint: ContractEndpoint,
  storageState: string,
): Promise<EndpointContract> {
  const browser = await chromium.launch();
  const context = await browser.newContext({ storageState });
  const page = await context.newPage();

  try {
    const waiting = page.waitForResponse(
      (r) => r.url().startsWith(endpoint.url),
      { timeout: 120_000 },
    );
    await page.goto(endpoint.viaBrowser!, { waitUntil: 'domcontentloaded' });
    const response = await waiting;
    const body = await response.text();

    let shape;
    try {
      shape = shapeOf(JSON.parse(body));
    } catch {
      shape = body.trim() === '' ? 'empty-body' : 'non-json-body';
    }
    return { status: response.status(), shape };
  } finally {
    await browser.close();
  }
}

test.describe('API contracts', () => {
  const captured: Baseline = {};

  for (const endpoint of CONTRACT_ENDPOINTS) {
    test(`contract holds: ${endpoint.name}`, async ({ request }) => {
      let current: EndpointContract;

      if (endpoint.viaBrowser) {
        const state = usableAuthState();
        test.skip(
          !state,
          `"${endpoint.name}" is captured through the app and needs a session; ` +
            'no usable storage state exists. Run setup-auth first — recording its ' +
            '401 would baseline the rejection, not the contract.',
        );
        test.setTimeout(180_000);
        current = await captureViaBrowser(endpoint, state!);
      } else {
        current = await capture(request, endpoint);
      }
      captured[endpoint.name] = { ...current, why: endpoint.why };

      if (UPDATING) {
        logger.info(
          `[contracts] recorded ${endpoint.name}: status ${current.status}`,
        );
        return;
      }

      const baseline = readBaseline()[endpoint.name];
      test.skip(
        !baseline,
        `No baseline for "${endpoint.name}" yet — run npm run test:contracts:update and commit it.`,
      );

      const changes = diffContract(baseline, current);
      expect(
        changes,
        `The "${endpoint.name}" contract changed.\n` +
          `  Why we watch it: ${endpoint.why}\n` +
          `  URL: ${endpoint.url}\n` +
          `  Changes:\n${changes.map((c) => `    - ${c}`).join('\n')}\n` +
          '  If this change is expected, run: npm run test:contracts:update',
      ).toEqual([]);
    });
  }

  test.afterAll(() => {
    if (!UPDATING) return;
    // Merge rather than replace: a run that captured only some endpoints
    // (a grep, a failure) must not delete the others' recorded history.
    const merged = { ...readBaseline(), ...captured };
    writeFileSync(BASELINE_PATH, `${JSON.stringify(merged, null, 2)}\n`);
    logger.info(
      `[contracts] baseline written: ${Object.keys(merged).length} endpoint(s) → ${BASELINE_PATH}`,
    );
  });
});
