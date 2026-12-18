// One registered automation account, as stored in the pool files. The ACS ID
// and the email it was registered with share an object so they can't drift.
/**
 * Lifecycle of one pool ACS ID:
 *
 *  - `false`     — free; self-heal may rotate to it.
 *  - `'current'` — in use right now (mirrors active-accounts.json).
 *  - `true`      — retired; never picked again.
 */
export type AcsIdUsage = boolean | 'current';

export interface AcsIdAccount {
  acsId: string;
  // Absent for accounts registered before the email was recorded — those used a
  // random generator and the address was never written down.
  email?: string;
  // See AcsIdUsage: false = free, 'current' = in use now, true = retired.
  used: AcsIdUsage;
  // Free-text annotation, e.g. "full-regression" or an SSO-conflict reference.
  note?: string;
}

export interface AcsIdPool {
  accounts: AcsIdAccount[];
}
