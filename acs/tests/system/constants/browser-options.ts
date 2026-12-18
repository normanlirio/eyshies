// Browser/context options the author-facing projects run with, shared with the setup
// projects that open their own dashboard contexts via browser.newContext().
//
// Without the site-isolation / web-security args the dashboard SPA's cross-origin
// calls are blocked and it renders zero status columns, so a live scan finds nothing
// and every journal silently skips. A project's `use.extraHTTPHeaders` does not reach
// browser.newContext() either — pass OSANO_HEADERS explicitly there.
export const BROWSER_ARGS = [
  '--disable-blink-features=AutomationControlled',
  '--disable-features=IsolateOrigins,site-per-process',
  '--disable-site-isolation-trials',
  '--disable-web-security',
  '--disable-features=BlockInsecurePrivateNetworkRequests',
  '--disable-features=InsecurePrivateNetworkRequestsBlocked',
];

export const OSANO_HEADERS = {
  'X-Osano-Suppress': 'true',
  DNT: '1',
};
