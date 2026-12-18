/**
 * Named test locks (Playwright 1.63+). Tests sharing a lock name never run at
 * the same time; everything else stays parallel.
 *
 *   test('unsubmit am', { lock: LOCKS.SCHOLAR1_EDITOR }, async () => { ... });
 *   test.describe('Logout', { lock: LOCKS.ACS_IDP }, () => { ... });
 *
 * Works across files, workers and projects — but NOT across CI jobs, where the
 * job graph is what keeps things apart. A lock on any test in a describe.serial
 * block holds for the whole block.
 */
export const LOCKS = {
  /** Scholar1 editor — one shared scholar1-auth.json, rewritten on each login. */
  SCHOLAR1_EDITOR: 'scholar1-editor',

  /** ssoimpl.acs.org — author and reviewer share one IdP, so sign-ins race. */
  ACS_IDP: 'acs-idp',
} as const;
