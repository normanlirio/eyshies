# CLAUDE.md — Publisher project

Project context for the **publisher** test suite. Auto-loaded when you work under `publisher/`.
Repo-wide working rules, the monorepo map, and the shared skills table live in the root `../CLAUDE.md`.

## What this is

Playwright + TypeScript end-to-end test automation for the **ChronosHub publisher frontend**, living inside a monorepo alongside the sibling **ACS Manuscript** test suite. All publisher-specific code is under `publisher/`. **Do not touch `acs/`** — it's a separate project owned by another teammate (see `../acs/CLAUDE.md`).

Tests run against multiple environments (staging, dev, prod — with emerald and ASCE prod variants) via GitHub Actions on a **Monday–Friday schedule at 11:00 AM Philippine Time** (cron `0 3 * * 1-5` UTC) or manually via `workflow_dispatch`. There is deliberately **no `push` trigger** — merges do not auto-run the suite. (A temporary 06:00 AM PHT A/B run was tested and removed: it confirmed the morning failures were environment downtime on the Demo/Karger/institution envs — all pure request timeouts, isolated to the ~6 AM window — so the suite stays at 11:00 AM.)

## Layout

```
publisher/                              ← THIS PROJECT
├── playwright.config.ts                CI: list + blob + json reporters
│                                       Local: list + allure + html
├── package.json                        publisher-only scripts/deps
├── tsconfig.json
├── .env                                Per-env secrets (STAGING_*, DEV_*, …)
├── .auth/state.json                    Saved auth state (git-ignored)
├── Test_Case_Documentation.xlsx        Canonical test-case spec
├── scripts/
│   └── update_test_case_status.py      Merges results.json → xlsx for Slack
├── src/
│   ├── pages/                          Page Object Model
│   │   ├── BasePage.ts                 Shared methods (navigate, click, auth restore, …)
│   │   ├── LoginPage.ts
│   │   └── admin/                      Admin pages (DashboardPage, AgreementManagerPage,
│   │                                    ArticleReportPage, PublicationPage, …)
│   ├── fixtures/base.fixture.ts        Playwright fixtures wiring page objects
│   ├── helpers/                        AuthHelper, TestHelper, ApiHelper
│   ├── config/                         environment.config.ts (cwd-resilient env loader),
│   │                                    global-setup, global-teardown
│   ├── utils/                          Logger, excelUtils, …
│   └── data/testData.ts                Test fixtures (IA lists, status maps, …)
└── tests/
    ├── Authentication/save-auth.spec.ts   Writes publisher/.auth/state.json
    ├── AgreementManager.spec.ts
    ├── allArticle.spec.ts
    ├── articleReport.spec.ts
    ├── invoiceManagement.spec.ts
    ├── JournalManager.spec.ts
    ├── dashboard.spec.ts
    ├── licenseManagement.spec.ts
    └── tools/                          On-demand specs (NOT in CI matrix):
        ├── timezone.spec.ts            Cross-tz UTC date assertions
        ├── api.spec.ts                 Direct API CRUD smoke
        ├── allArticleOldVsNew.spec.ts  Legacy-vs-new article audit
        ├── checkLifecycle.spec.ts      Published article lifecycle audit
        ├── fetchArticleCache.spec.ts   Local article-cache builder
        └── sftpUpload.spec.ts          Batch SFTP upload
```

**`.env` lives at `publisher/.env`** (moved from root during the monorepo merge). `environment.config.ts` walks `process.cwd()` → `publisher/.env` → repo-root `.env` so it loads cleanly whether you run from `publisher/` (CLI), from repo root (VS Code Playwright extension), or anywhere else.

## Conventions

- **Page objects extend `BasePage`** and expose async methods that locate + act + assert. Constructor sets `this.url` for `navigate()`.
- **Tests use fixtures from `base.fixture.ts`**, not raw `page`. Add new page objects there.
- **Auth flow**: `Authentication/save-auth.spec.ts` logs in once and saves `.auth/state.json`. Other tests call `dashboardPage.navigateWithAuth()` to restore state. CI uploads/downloads this artifact between jobs.
- **Environment-aware data** (`testData.ts`) — the `dateFormat`, IA list, and similar values branch on `envConfig.getEnvironment()`.
- **Date format differs by env**: staging uses `DD/MM/YYYY`, dev uses `MM/DD/YYYY`. Use `TestHelper.formatDate` / `parseDateLocalDMY`. **Caveat for `/app/` pages**: per Birna, the actual rendered format on the new `/app/` pages comes from a per-customer Umbraco `dateFormat` prop (`Default` | `DDMMYYYY` | unset). When the prop is unset (which is the case for the customers we test with on both envs), different renderers can default to different formats — so the article card and the article detail page can disagree (e.g. card `08/12/2025`, detail `12/08/2025` for the same underlying Aug 12). `PublicationPage.datesAreFormatEquivalent()` accepts both interpretations as equivalent in `validateDetailPage` — drop that tolerance once the date-handling rewrite Birna mentioned ships and the dateFormat prop is universally set.
- **Dates display as UTC calendar date** across the app — datepickers, table date columns, and the agreement panel's `Last updated:` value all render `YYYY-MM-DD` in UTC, regardless of the runner's local timezone (verified in `tests/tools/timezone.spec.ts`). Use `formatUTCToDisplay(iso)` (in `AgreementManagerPage`) when comparing API timestamps to displayed dates — never `TestHelper.formatDate(new Date())` for that comparison, since it returns local-today and will fail on the UTC midnight boundary.
- **Agreement status rules (Linear DND-172)** — applied throughout `AgreementManagerPage`:
  - **Upcoming**: `startDate > today` (deciding date irrelevant)
  - **Expired**: `endDate < today` **AND** `decidingDate === 'Accepted'`
  - **Active**: everything else
  - The API field is `selectionType` (string in the listing endpoint, `{value:{name}}` object in the detail endpoint); `setupAgreementDetails` already maps it to `decidingDate` for form-data callers. For table-row filter validation, `getDecidingDateMap()` builds a `name → selectionType` lookup from the listing API and threads `decidingDate` through `validateRowWithSingleStrategy` / `validateRowWithCompositeStrategy`. Each strategy declares `needsDecidingDate: boolean` so the lookup is only fetched when the rule actually requires it (Active-only, Expired-only, Active+Upcoming, Upcoming+Expired need it; Upcoming-only and Active+Expired don't).
  - **Rollout state**: deployed on both dev (Karger) and staging (Demo) — confirmed by Birna. `validateAgreementStatus` additionally fetches the listing API and asserts `selectionType === 'Accepted'` whenever the expected status is `Expired`, so a server-side mis-store of the deciding-date field would surface as a test failure rather than slip through.
  - **Expires-in countdown is gated on the same rule**: the `Active (expires in N days)` countdown copy in the status header only renders when `decidingDate === 'Accepted'`. For Active agreements with any other deciding date (`Submitted` / `Published` / etc.), the agreement effectively never expires, so the frontend correctly leaves `<span class="agreement__meta-value--time-to-expire">` empty. `validateExpirationTextIfActive` short-circuits in that case — don't expect the countdown to render unless the deciding date is `Accepted`.
- **Expires-today copy (Linear DND-460)** — when `endDate === today`, the agreement detail panel now renders `Active (expires today)` instead of the previous off-by-one `Active (expires in 1 day)`. `validateExpirationTextIfActive` enforces the corrected copy strictly — only the literal `"today"` is accepted on the `daysUntilExpiration === 0` branch. Deployed on both dev and staging.
- **License-suffix normalization (Karger dev)** — article cards on dev append ` Signed` / ` Signature pending` to the bare license string. The API still returns the bare value. `PublicationPage.normalizeLicense()` strips that suffix at both capture sites (card and detail page) so comparisons stay equal. Don't reintroduce strict equality on raw card text without normalizing.
- **Article-card copy buttons** are no longer `<button aria-label="Copy …">`; they're now `<div class="article-card__copy-icon" title="Copy …">`. Locate them via the `title=` attribute on the icon container.
- **Timeouts** are env-driven via `playwright.config.ts` (`actionTimeout`, `navigationTimeout = timeout × 2` in CI). Don't hardcode magic numbers in pageobjects unless explicitly tuning for slow envs.

## Common commands

**All commands run from `publisher/`.** `cd publisher` first, or include the directory in the command.

```
cd publisher
npm run test:staging                              # full suite on staging
npm run test:dev                                  # full suite on dev
npm run auth:save                                 # refresh .auth/state.json (run before tests)
npx playwright test tests/<spec>.spec.ts -g "test name"
npx playwright show-trace test-results/.../trace.zip
```

The VS Code Playwright extension picks up both `acs/playwright.config.ts` and `publisher/playwright.config.ts` automatically (auto-discovery). To toggle: command palette → **`Test: Toggle Playwright configs`**.

## Test case documentation

`publisher/Test_Case_Documentation.xlsx` is the canonical test-case spec.

Sheets:
- `Test Cases Summary` — rollup of test counts per suite/describe block + grand total
- `Agreement Manager` — test cases AM-001 through AM-NNN
- `Article List` — test cases AA-001 through AA-NNN
- `Article Report` — test cases AR-001 through AR-NNN
- `Invoice Management` — test cases IM-001 through IM-NNN (legacy `/actionlist` page)
- `Invoice List` — test cases IL-001 through IL-NNN (new `/app/invoice-list` page). **66 tests, but IDs run to IL-069** — IL-013, IL-014, IL-036 were retired when the product removed the "Other" status tab (the Status×Sort and Invoice-action groups are generated per tab, so dropping a tab vacated those IDs). We don't renumber — the `@IL-xxx` tag is the join key to the results/pipeline, so retired IDs are left as permanent gaps. Rows are kept in Test-ID order (like the other suite sheets).

Each suite sheet has columns:
`Test ID | Describe Block | Test Name | Preconditions | Test Steps | Expected Result | Environments`

Header style across all suite sheets: bold white text on dark-blue fill (002F5496), centered, font size 10, wrap text. Column widths A:10, B:28, C:40, D:35, E:45, F:45, G:18. Summary sheet uses font size 11, widths A:30, B:40, C:15.

**Body row fills (important — easy to miss):** every test row in every suite sheet is tinted with a pastel fill matching its describe block. The full row (A–G) shares one fill. Adjacent describe blocks rotate through the palette. The same palette is used in `Test Cases Summary` for the per-block rollup rows:

| Order | Hex |
|---|---|
| 1 | `DDEEFF` light blue |
| 2 | `D5EAD5` light green |
| 3 | `FFF2CC` light yellow |
| 4 | `FCE4D6` light orange |
| 5 | `EDE7F6` light purple |
| 6 | `D5EEF5` lighter blue |
| 7 | `FDE9D9` light peach |

Suite totals are bold on light-blue (`D6E4F0`); grand total is bold white on dark-blue (`002F5496`).

When adding/modifying tests in `publisher/tests/<suite>.spec.ts`, update the matching row(s) in this xlsx and bump the rollup in `Test Cases Summary` (including the grand total). Use the `xlsx` skill (openpyxl) for read/write so existing formatting and column widths are preserved. New suites get a new sheet with the same column structure plus a new section in the summary above the grand total.

### Test ID tag convention

Every spec test is annotated with a Playwright tag in the form `@<SUITE>-<NNN>` (e.g. `@AM-001`, `@AA-129`, `@AR-005`, `@IM-008`). The tag is the join key between Playwright's JSON output and the row in the xlsx — `publisher/scripts/update_test_case_status.py` reads the JSON, extracts each `spec.tags`, looks up the matching xlsx row by Test ID, and fills the `Staging Status` / `Dev Status` columns (Passed / Failed / Flaky / Not run, with conditional formatting).

Annotation pattern:

```ts
// Static test:
test('Validate table show active only', { tag: '@AM-001' }, async ({...}) => {...})

// Parameterized test (use a computed ID derived from the iteration variables):
for (const [index, agreement] of agreementData.entries()) {
  const testId = `AM-${String(8 + index).padStart(3, '0')}`
  test(`Fill agreement form - ${agreement.description}`, { tag: `@${testId}` }, async ({...}) => {...})
}

// When iteration order doesn't match the xlsx ID order, define an explicit map:
const sortIdMap: Record<string, string> = {
  'Name|ascending': 'AM-027', 'Name|descending': 'AM-028',
  // ...
}
for (const order of orderBy) for (const column of columnNames) {
  test(`Sort by ${column} - ${order}`, { tag: `@${sortIdMap[`${column}|${order}`]}` }, ...)
}
```

The CI pipeline (`.github/workflows/publisher.yml`):
1. `save-auth` × 4 envs (staging, dev, **preprod**, **devtampere**) — logs in, uploads `auth-state-{env}` artifact (intermediate, 1-day retention). All four envs feed every suite below.
2. `run-tests` × **13 matrix jobs** — **Invoice List** runs on all 4 envs (staging, dev, **preprod** (Thieme), **devtampere** (institution)); **Agreement Manager / Article List / Article Report run on staging + dev + preprod only** — devtampere (institution) is **held** for those three suites via matrix `exclude` until each is made customer-aware for institution. (4 Invoice List + 3×3 AM/AA/AR = 13.) **Invoice Management (legacy `/actionlist`) was removed from CI** — superseded by Invoice List. **Requires GitHub secrets `PREPROD_*` and `DEVTAMPERE_*`** (BASE_URL, APP_USERNAME, APP_PASSWORD, API_BASE_URL, API_KEY, API_PROFILE_ID, API_USER_ID) mirroring the existing `STAGING_*`/`DEV_*` secrets. AM/AA/AR are validated on staging + dev + **preprod** (Thieme, pre-prod fixes landed); they are **not yet customer-aware for institution** (dev-tampere) — hence the exclude. When a suite is adapted for institution, drop its `exclude` entry and the `envsFor` special-case in `notify-slack`. Each job:
   - Downloads its env's auth state.
   - DEV jobs run a curl health-check first; aborts early if DEV is unreachable.
   - Runs the spec with the CI reporter config (`list` + `blob` + `json`).
   - Uploads `stats-<suite>-<env>-<run>`, `results-<suite>-<env>-<run>`, `blob-report-<suite>-<env>-<run>` — all intermediate, 1-day retention.
3. `merge-reports` downloads all 6 `blob-report-*` artifacts, runs `npx playwright merge-reports --reporter html`, and uploads the consolidated **`playwright-report`** artifact (the keeper, 30-day retention). This produces the single browsable HTML report in the Actions UI.
4. `notify-slack` downloads all `results-*` artifacts, runs `publisher/scripts/update_test_case_status.py` against `publisher/Test_Case_Documentation.xlsx`, and uploads the resulting `Test_Case_Documentation_<date>.xlsx` to Slack via `files.uploadV2`. The xlsx attachment appears as a clickable card right below the stats summary message. The Slack message lists Invoice List across all 4 envs and AM/AA/AR across staging + dev + preprod (institution held). **Per-test xlsx status columns are H=Staging, I=Dev, J=Preprod, K=Institution** on every suite sheet (`update_test_case_status.py` `ENV_COLUMN`; it matches env by the filename's trailing token so `devtampere` isn't misfiled as `dev`).

**What's deliberately NOT in CI anymore**: Allure (removed — local-only now) and the per-job `test-failures-*` traces (removable noise; trace info still appears inside the merged Playwright HTML report).

When adding a new test, you must:
1. Add a row to the matching suite sheet in `Test_Case_Documentation.xlsx` with a fresh ID (next free `<SUITE>-<NNN>`).
2. Add the `{ tag: '@<SUITE>-<NNN>' }` annotation in the spec.
3. Bump the per-block + grand-total counts on the `Test Cases Summary` sheet.
