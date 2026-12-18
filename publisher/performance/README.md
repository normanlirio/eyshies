# Performance testing (k6) — ChronosHub publisher

Load/latency testing for the ChronosHub publisher frontend. The harness lives here; the
k6 scripts live beside the Playwright specs in `publisher/tests/Performance/`.

Nothing here affects the Playwright suite. The k6 scripts are plain `.js` and do not match
Playwright's `*.spec.ts` testMatch, so `npx playwright test` ignores them (verified), and
`tsc --noEmit` skips them since `allowJs` is off.

Ticket: **COL-1483 — Testing site performance** (sub-issue of COL-386, "Karger: site
performance seriously degraded").

## What we measure and why

Romy asked for three workflows:

| # | Journey | Destination |
|---|---------|-------------|
| 1 | Article List → click article | `/publication/{id}` |
| 2 | Article List → click author link | `/user/{id}` |
| 3 | People (`/researchers`) → Show profile | `/user/{id}` |

The destinations are the legacy server-rendered pages; the two `/app/*` list pages are
the newer SPA. Timing them separately is the point — it tells us whether time is going
into the server or into the browser.

## Prerequisites

- **k6** — already installed (`k6 version` → v1.6.1). Otherwise: `winget install k6 --source winget`.
- **Node 18+** — only for `run.mjs`, which resolves the environment block. No npm install needed.
- **Chromium** — the browser scenario needs one. k6 finds Chrome/Edge automatically; if not,
  point it at Playwright's copy:
  `set K6_BROWSER_EXECUTABLE_PATH=C:\Users\<you>\AppData\Local\ms-playwright\chromium-*\chrome-win\chrome.exe`
- **`publisher/.env`** — reuses the existing `<PREFIX>_*` blocks (`STAGING_*`, `PROD_*`, …).

## Running

```bash
node publisher/performance/run.mjs smoke --env=staging
node publisher/performance/run.mjs pages-http --env=prod --sample=20 --repeats=3
node publisher/performance/run.mjs journeys-browser --env=prod --sample=10
```

Run from the repo root or from `publisher/` — `run.mjs` resolves its own paths.

`--env` accepts any prefix in `publisher/.env`: `staging`, `stagingthieme`, `dev`,
`devtampere`, `preprod`, `prod` (= Thieme prod). Add `--json` to also write raw samples.
Summaries land in `performance/results/` (git-ignored).

| Scenario | What it does | Runtime |
|---|---|---|
| `smoke` | Logs in, hits one of each page type, checks for 200s. Run this first on a new environment. | ~40s |
| `pages-http` | Fetches the HTML document only, no browser. Isolates **server time**. | ~5 min |
| `journeys-browser` | Drives the three journeys in real Chromium. Full **user-perceived** time. | ~15 min at `--sample=10` |

## Reading the numbers

| Metric | Means | Watch for |
|---|---|---|
| `page_ttfb` | Time to first byte — server think time | High here = backend/database problem |
| `page_time_to_content` | Until the content is actually **on screen** | **The headline number.** What the user waits for |
| `page_fcp` / `page_lcp` | First / largest contentful paint | LCP is the standard "page loaded" metric |
| `page_render_time` | LCP − TTFB — browser-side cost | High here with low TTFB = frontend problem |
| `journey_click_to_ready` | Click → destination usable | Romy's "how responsive is it" |
| `browser_web_vital_inp` | Interaction to Next Paint | The standard responsiveness metric |
| `page_blocking_time` | Main-thread blocking (long tasks over 50ms) | **The other half of "responsive"** — high = the page freezes |
| `page_long_tasks` | Count of tasks over 50ms | Many = janky scrolling and delayed clicks |
| `page_transfer_kb` / `page_request_count` | Page weight | Heavy pages on slow connections |

**Load event vs time-to-content.** On staging the article-list `load` event fires at ~7s
but cards don't render until ~21s. Anything that reports only the load event will badly
understate the wait. `page_time_to_content` is the honest number.

## Production rules

Thieme prod (`thieme.chronoshub.io`) is a client-owned system. These are enforced by
convention, and `run.mjs` prints a reminder banner:

1. **Measurement only — single VU, sequential, with think time.** No ramp, stress or soak
   runs against prod. If we need to know whether it degrades under concurrency, that runs
   on pre-prod, and only after asking.
2. **Read-only.** The scripts never click Impersonate on `/user/{id}`, never submit forms,
   never create data. The only non-navigation interaction is an inert Escape keypress.
3. **No personal data in results.** `/researchers` lists ~18,000 real people with real email
   addresses. Results contain IDs and timings only — no screenshots, no saved HTML.

## Status

Thresholds in `config/thresholds.js` are **provisional guard-rails, not agreed targets** —
they catch "something is badly wrong". The first prod run is a calibration run; replace them
with baseline + margin once we have Thieme prod numbers and Romy has signed off.

## Layout

```
publisher/
├── performance/                 the harness
│   ├── run.mjs                  env resolution + k6 launcher
│   ├── config/env.js            reads the -e flags
│   ├── config/thresholds.js     provisional pass/fail
│   ├── lib/auth.js              form login → cookies + platform_token
│   ├── lib/targets.js           publication / user ids to sample
│   ├── lib/browser-page.js      timing helpers + k6/browser workarounds
│   ├── lib/metrics.js           custom trends
│   └── results/                 run output (git-ignored)
└── tests/Performance/           the k6 scripts
    ├── smoke.js
    ├── pages-http.js
    └── journeys-browser.js
```

## k6 gotchas worth knowing

All confirmed against staging on 2026-09-10, and all of them fail *silently* rather than loudly:

- **The cookie jar is per-VU.** A login in `setup()` does not authenticate the VUs — they
  quietly receive the login page instead, and a naive check on `status === 200` passes.
  `ensureSession()` handles this, and `isLoginPage()` guards it.
- `page.waitForNavigation()` resolves before the navigation happens; `page.waitForURL()`
  times out even after the URL changed. We poll URL + content marker instead.
- `performance.getEntriesByType('largest-contentful-paint')` is always empty — LCP needs a
  `PerformanceObserver` with `buffered: true`.
- k6's locator has no `.first()` (that is Playwright) — use `page.$$()`.
- The **author link opens a new tab**, so journey 2 measures on the popup.

### Auth, briefly

`POST /post.aspx` with `_function=userlogin` returns the whole cookie set in one shot,
including `platform_token` — the RS256 JWT the SPA sends as `Authorization: Bearer` to
`api-platform-*.chronoshub.io`. No OIDC redirect chase needed. The token lasts **60 minutes**,
so runs longer than that would need a re-login (none currently do).
