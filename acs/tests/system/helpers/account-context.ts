import type { TestInfo } from '@playwright/test';
import { accountFromStorageState } from '../fixtures/config/test-config';
import { logger } from '../utils/logger.instance';

// Projects that have already announced their account in this worker process.
const announced = new Set<string>();

/**
 * Log, once per project per worker, which ACS account the tests run as.
 *
 * `use.storageState` only names a file, never the ACS ID inside it, and
 * self-heal can rotate that ID mid-run — so resolve and print it.
 */
export function logAccountInUse(testInfo: TestInfo): void {
  const project = testInfo.project.name;
  if (announced.has(project)) return;
  announced.add(project);

  const account = accountFromStorageState(testInfo.project.use.storageState);
  logger.warn(
    account
      ? `[${project}] running as ${account.key} = ${account.acsID} (from ${account.source})`
      : `[${project}] no storage state — this project signs in itself`,
  );
}
