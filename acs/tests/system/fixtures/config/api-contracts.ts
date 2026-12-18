/**
 * The read-only endpoints whose CONTRACT the suite depends on.
 *
 * Every entry here is an endpoint that has broken a test by changing shape or
 * status without anyone noticing — or would, if it did. Adding one costs
 * nothing at runtime (a single GET) and buys a dated record of what it returned.
 *
 * STRICTLY READ-ONLY. Never add a POST/PUT/PATCH/DELETE: this runs nightly and
 * must not mutate anything.
 */
export interface ContractEndpoint {
  /** Stable key — it is what the baseline file is keyed on, so do not rename casually. */
  name: string;
  url: string;
  /** Why it is worth watching. Shows up in the failure message. */
  why: string;
  /**
   * The app page whose load triggers this call.
   *
   * Some api-platform endpoints 401 for a REPLAYED session, because an
   * automated login yields an OIDC ID token with no API scope (2026-07-29) —
   * a direct GET with the storage state is rejected however valid the session
   * is. The browser, having completed the real exchange, calls them fine. So
   * these are captured by loading the page and recording the response the app
   * itself receives, which is also the contract the suite actually depends on.
   *
   * Captured endpoints are SKIPPED when no usable storage state exists;
   * recording a 401 would baseline the rejection instead of the shape.
   */
  viaBrowser?: string;
}

const API = 'https://api-platform-preprod.chronoshub.io';
const APP = 'https://publishprep.acs.org';

export const CONTRACT_ENDPOINTS: ContractEndpoint[] = [
  {
    name: 'user-search-email-miss',
    url: `${APP}/handlers/api/platform/users/search/email?q=nobody_${'contract'}_probe@chronoshub-qa.invalid`,
    why: 'TC_090: this answered 400 "User not found" until 2026-11-02, then 200 with a null body. The change was invisible until a test went red.',
  },
  {
    name: 'user-search-email-empty-q',
    url: `${APP}/handlers/api/platform/users/search/email?q=`,
    why: 'The only surviving 400 on this endpoint. If it stops being a client error the suite should know.',
  },
  {
    name: 'journal-form-acs-es',
    url: `${API}/Core/Publications/publications/form/acs/acs-es`,
    why: 'Drives every validation and submission spec — field list, required flags, special-issue options. A renamed field here fails specs three frames away.',
    viaBrowser: 'https://publishprep.acs.org/app/submission?journal=acs-es',
  },
  {
    name: 'author-types',
    url: `${APP}/handlers/api/platform/acs/publications/authortypes`,
    why: 'Author role vocabulary used across author-information specs.',
  },
];
