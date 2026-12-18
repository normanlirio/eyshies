import { test as acsTest } from '@fixtures/types/interfaces';

const AUTH_STATES = [
  'tests/system/fixtures/auth/auth.json',
  'tests/system/fixtures/auth/auth-account2.json',
  'tests/system/fixtures/auth/auth-account3.json',
];

export const test = acsTest.extend({
  // Playwright requires the first arg to be an object-destructuring pattern;
  // `{}` means this fixture has no dependencies. (eslint's no-empty-pattern
  // conflicts with that required idiom.)
  // eslint-disable-next-line no-empty-pattern
  storageState: ({}, use, testInfo) =>
    use(AUTH_STATES[testInfo.workerIndex % AUTH_STATES.length]),
});
