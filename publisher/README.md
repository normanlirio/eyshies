# ChronosHub Test Automation Framework

Enterprise-grade Playwright automation framework for testing the ChronosHub academic publishing platform across multiple publisher environments.

## Table of Contents
- [Overview](#overview)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Running Tests](#running-tests)
- [Environments](#environments)
- [Test Suites](#test-suites)
- [Utilities](#utilities)
- [Reporting](#reporting)
- [CI/CD Pipeline](#cicd-pipeline)
- [Best Practices](#best-practices)

---

## Overview

Built with a layered Page Object Model architecture, this framework covers UI automation, API validation, file operations, and cross-site data comparison across multiple ChronosHub publisher environments.

**Tech Stack:**
- **Playwright 1.58** — Browser automation (Chromium, Firefox, WebKit, Mobile)
- **TypeScript** — Strict-mode type-safe test development
- **Page Object Model** — 17 admin page object classes + base components (`BasePage`, `LoginPage`, `RoleSelectionPage`)
- **Allure + HTML Reporter** — Dual reporting with rich artifacts
- **xlsx** — Excel-driven data testing and result export
- **ssh2-sftp-client** — SFTP batch upload automation
- **dotenv** — Multi-environment configuration management
- **autoskills** — AI-agent skill packs at `.agents/skills/` (mirrored to `.claude/skills/`) for Playwright, TypeScript, accessibility, and frontend best practices

**Test Coverage — regression suites (`tests/`):**
- ✅ Dashboard — menu navigation across all pages (**13 tests**)
- ✅ Article List — status tabs, sort, search, filters, pagination, article-card vs API validation (**129 tests**)
- ✅ Agreement Manager — filters, search, forms, sorting, pagination, required-field validation, edit, form field rules (**47 tests**)
- ✅ Article Report — date range, institutional agreement, status criterion, Excel download validation (**10 tests**)
- ✅ Invoice Management — status tab filtering, badge totals, empty-state behavior, search by column (**12 tests**)
- ✅ Journal Manager — Excel-to-web data validation, status, search, required fields, collection management (**44 tests**)
- ✅ License PDF Download — batch download with retry and skip-existing logic

**Operational tools (`tests/tools/` — run on demand, not part of the regression matrix):**
- 🛠️ Old vs New Articles — cross-site discrepancy audit with Excel export
- 🛠️ checkLifecycle — scans every Published article for lifecycle date violations
- 🛠️ fetchArticleCache — builds local JSON cache of all articles for the audits above
- 🛠️ SFTP Upload — batch parallel upload with validation
- 🛠️ API spec — direct API CRUD smoke checks
- 🛠️ Timezone — timezone-aware date/time validation across three regions

---

## Project Structure

The publisher framework lives under `publisher/` inside the `Automation-Frontend` monorepo (sibling to `acs/`, which is a separate project owned by another teammate). All paths below are relative to the monorepo root.

```
Automation-Frontend/                     # monorepo root
├── .github/
│   └── workflows/
│       ├── publisher.yml                # GitHub Actions pipeline (this project)
│       └── acs.yml                      # ACS pipeline (untouched)
├── acs/                                 # sibling project — DO NOT TOUCH
├── publisher/                           # THIS PROJECT
│   ├── playwright.config.ts             # CI: list+blob+json; Local: list+allure+html
│   ├── tsconfig.json
│   ├── package.json                     # publisher-only deps + scripts
│   ├── .env                             # Per-env secrets (git-ignored)
│   ├── .auth/state.json                 # Saved auth state (git-ignored)
│   ├── CLAUDE.md → ../CLAUDE.md         # Project context lives at monorepo root
│   ├── Test_Case_Documentation.xlsx     # Canonical test case spec (AM/AA/AR/IM)
│   ├── README.md                        # this file
│   ├── scripts/
│   │   └── update_test_case_status.py   # Merges results.json → xlsx for Slack
│   ├── src/
│   │   ├── components/
│   │   │   ├── DataPageComponent.ts     # Reusable data table/form component
│   │   │   └── RequiredField.ts         # Form field validation component
│   │   ├── config/
│   │   │   ├── environment.config.ts    # cwd-resilient env loader (searches cwd → publisher/ → repo root)
│   │   │   ├── environment.types.ts     # EnvironmentConfig + Environment types
│   │   │   ├── global-setup.ts          # Pre-test global setup
│   │   │   └── global-teardown.ts       # Post-test global teardown
│   │   ├── data/
│   │   │   ├── testData.ts              # Shared test constants and enums
│   │   │   ├── menuItems.ts             # Dashboard menu → page fixture mapping
│   │   │   ├── files/                   # Input Excel files (journals, IDs)
│   │   │   └── downloadedFiles/         # Output directory (PDFs, Excel reports)
│   │   ├── fixtures/
│   │   │   └── base.fixture.ts          # All page object fixtures
│   │   ├── helpers/
│   │   │   ├── ApiHelper.ts             # API request context wrapper
│   │   │   ├── AuthHelper.ts            # Login flow and auth state management
│   │   │   ├── Endpoint.ts              # API endpoints, URL builder, getApiParams()
│   │   │   ├── TestHelper.ts            # Random data generators and test utilities
│   │   │   ├── payload.ts               # Reusable API request payloads
│   │   │   └── types/article.types.ts   # ArticleAPIItem, ArticleCardDetails, etc.
│   │   ├── pages/
│   │   │   ├── BasePage.ts              # Abstract base (navigate, click, auth restore, table helpers)
│   │   │   ├── LoginPage.ts
│   │   │   ├── RoleSelectionPage.ts
│   │   │   ├── author/                  # Reserved for author-side page objects
│   │   │   └── admin/                   # 17 admin page objects
│   │   │       ├── AccountsPage.ts
│   │   │       ├── AgreementManagerPage.ts
│   │   │       ├── AgreementReportPage.ts
│   │   │       ├── ApprovalDashboardPage.ts
│   │   │       ├── ArticleReportPage.ts
│   │   │       ├── DashboardPage.ts
│   │   │       ├── EmailLogPage.ts
│   │   │       ├── GrantsPage.ts
│   │   │       ├── InvoiceManagementPage.ts
│   │   │       ├── JournalManagerPage.ts
│   │   │       ├── JournalsPage.ts
│   │   │       ├── LicenseManagementPage.ts
│   │   │       ├── OldPublicationPage.ts
│   │   │       ├── OrganisationsPage.ts
│   │   │       ├── PeoplePage.ts
│   │   │       ├── PublicationPage.ts
│   │   │       └── UserPage.ts
│   │   ├── test-data/
│   │   │   ├── agreementData.json       # Parametrized agreement form scenarios
│   │   │   └── journalData.json         # Journal validation data
│   │   └── utils/
│   │       ├── logger.ts                # Timestamped logger (info/warn/error/debug)
│   │       ├── excelUtils.ts            # Excel read/write helpers
│   │       ├── pdfDownloader.ts         # Batch PDF downloader with retry
│   │       └── sftpUploader.ts          # Batch SFTP uploader
│   ├── tests/
│   │   ├── Authentication/save-auth.spec.ts   # Writes publisher/.auth/state.json
│   │   ├── tools/                       # Non-regression — run on demand
│   │   │   ├── allArticleOldVsNew.spec.ts
│   │   │   ├── api.spec.ts
│   │   │   ├── checkLifecycle.spec.ts
│   │   │   ├── fetchArticleCache.spec.ts
│   │   │   ├── sftpUpload.spec.ts
│   │   │   └── timezone.spec.ts
│   │   ├── allArticle.spec.ts
│   │   ├── AgreementManager.spec.ts
│   │   ├── articleReport.spec.ts
│   │   ├── dashboard.spec.ts
│   │   ├── invoiceManagement.spec.ts
│   │   ├── JournalManager.spec.ts
│   │   └── licenseManagement.spec.ts
│   ├── allure-results/                  # Raw Allure data (generated locally — not in CI)
│   ├── allure-report/                   # Allure HTML report (generated locally — not in CI)
│   ├── playwright-report/               # Playwright HTML report (generated)
│   ├── blob-report/                     # Binary blob report (CI matrix jobs only — merged into playwright-report)
│   └── test-results/                    # Failure artifacts — screenshots, videos, traces
├── .agents/skills/                      # Canonical AI-agent skills (autoskills, repo-root)
├── .claude/skills/                      # Mirror auto-discovered by Claude Code (repo-root)
└── CLAUDE.md                            # Project context auto-loaded each session
```

> All `npm` and `npx playwright` commands run from inside `publisher/`. The VS Code Playwright extension auto-discovers both `acs/` and `publisher/` configs — toggle via command palette → **`Test: Toggle Playwright configs`**.

---

## Getting Started

### Prerequisites
- Node.js v18+
- npm

### Installation

```bash
cd publisher
npm install
npx playwright install chromium
```

> Don't run `npm install` from the monorepo root — there's no root `package.json`. Always work from `publisher/`.

### Environment Setup

Create a `.env` file inside **`publisher/`**. The `ENVIRONMENT` variable at the top controls which block of settings is active.

> The env loader at `src/config/environment.config.ts` walks `process.cwd()` → `publisher/.env` → repo-root `.env`, so the config loads cleanly whether you invoke Playwright from `publisher/` (CLI) or from the repo root (VS Code Playwright extension).

```env
ENVIRONMENT=staging

# ── STAGING ───────────────────────────────────────────
STAGING_BASE_URL=https://your-staging-site.chronoshub.io/
STAGING_HEADLESS=true
STAGING_TIMEOUT=30000
STAGING_SLOW_MO=0
STAGING_TRACE=on-first-retry
STAGING_APP_USERNAME=your-email@example.com
STAGING_APP_PASSWORD=your-password
STAGING_BROWSER=chromium
STAGING_VIEWPORT_WIDTH=1920
STAGING_VIEWPORT_HEIGHT=1080
STAGING_API_BASE_URL=https://api-platform-stg.chronoshub.io
STAGING_API_PROFILE_ID=your-profile-id
STAGING_API_USER_ID=your-user-id
STAGING_SFTP_ADDRESS=your-sftp-server.com
STAGING_SFTP_USERNAME=your-username
STAGING_SFTP_PASSWORD=your-password
STAGING_SFTP_REMOTE_PATH=/remote/path

# ── DEV ───────────────────────────────────────────────
DEV_BASE_URL=https://your-dev-site.chronoshub.io/
DEV_HEADLESS=false
DEV_TIMEOUT=30000
DEV_SLOW_MO=500
DEV_TRACE=retain-on-failure
DEV_APP_USERNAME=your-dev-email@example.com
DEV_APP_PASSWORD=your-dev-password
DEV_BROWSER=chromium
DEV_VIEWPORT_WIDTH=1920
DEV_VIEWPORT_HEIGHT=1080
DEV_API_BASE_URL=https://api-platform-dev.chronoshub.io
DEV_API_PROFILE_ID=your-profile-id
DEV_API_USER_ID=your-user-id
DEV_SFTP_ADDRESS=
DEV_SFTP_USERNAME=
DEV_SFTP_PASSWORD=
DEV_SFTP_REMOTE_PATH=

# ── PROD ──────────────────────────────────────────────
PROD_BASE_URL=https://your-prod-site.chronoshub.io/
PROD_HEADLESS=true
PROD_TIMEOUT=30000
PROD_SLOW_MO=0
PROD_TRACE=on-first-retry
PROD_APP_USERNAME=your-prod-email@example.com
PROD_APP_PASSWORD=your-prod-password
PROD_BROWSER=chromium
PROD_VIEWPORT_WIDTH=1920
PROD_VIEWPORT_HEIGHT=1080
PROD_API_BASE_URL=https://api-platform-prod.chronoshub.io
PROD_API_PROFILE_ID=your-profile-id
PROD_API_USER_ID=your-user-id
```

### Save Authentication State

Run once per environment to cache login cookies — dramatically speeds up subsequent test runs.

```bash
npm run auth:save           # staging/dev environment
npm run auth:save:prod      # prod environment
```

Cookies are saved to `.auth/state.json` and reused by all test fixtures automatically.

---

## Running Tests

### All tests
```bash
npm test
```

### Specific test file
```bash
npm test -- tests/AgreementManager.spec.ts
npm test -- tests/allArticle.spec.ts
npm test -- tests/articleReport.spec.ts
```

### By environment
```bash
npm run test:staging   # STAGING environment
npm run test:dev       # DEV environment
npm run test:prod      # PROD environment
```

### Browser options
```bash
npm run test:headed     # Visible browser window
npm run test:chromium   # Chromium only
npm run test:firefox    # Firefox only
npm run test:webkit     # WebKit / Safari only
npm run test:mobile     # Mobile Chrome + Safari
```

### Debug and UI mode
```bash
npm run test:ui     # Playwright interactive UI
npm run test:debug  # Step-through debugger
```

### TypeScript check
```bash
npm run build
```

---

## Environments

The framework supports three environments controlled by the `ENVIRONMENT` variable in `.env`:

| Environment | Variable Prefix | Typical Use |
|---|---|---|
| `staging` | `STAGING_*` | Stable staging environment |
| `dev` | `DEV_*` | Development environment |
| `prod` | `PROD_*` | Production publisher sites |

All environment-specific values (base URL, API URL, profile ID, user ID, credentials, SFTP, viewport, etc.) are loaded automatically by `EnvironmentManager`. No code changes needed when switching environments — only the `.env` file.

**Path aliases** (configured in `tsconfig.json`):

```
@pages/*    → src/pages/*
@helpers/*  → src/helpers/*
@config/*   → src/config/*
@utils/*    → src/utils/*
@fixtures/* → src/fixtures/*
```

---

## Test Suites

### 1. Dashboard (`dashboard.spec.ts`)

Validates that every dashboard menu item navigates to the correct page and loads successfully. Tests are generated dynamically from `src/data/menuItems.ts` — adding a new menu item automatically adds a new test.

---

### 2. Article List (`tests/allArticle.spec.ts`)

Validates the Article List publication management page across its full feature set. **129 tests** total — all parameterized against `src/data/testData.ts` (`sortBy`, `articleStatus`, `searchTerms`, `filterBy`).

| Describe block | Tests | How they're generated |
|---|---|---|
| Status and Sorting | 32 | 4 `sortBy` × 4 `articleStatus` × 2 (validate ALL pages + validate RANDOM pages) |
| Search, Status and Sorting | 20 | 5 `searchTerms` × 4 `sortBy`; iterates all status tabs internally |
| Filter — Standalone | 6 | Each of the 6 single-filter values |
| Filter — Paired | 15 | All 2-filter combinations |
| Filter — Triple | 20 | All 3-filter combinations |
| Filter — Quad | 15 | All 4-filter combinations |
| Filter — Quint | 6 | All 5-filter combinations |
| Filter — Full | 1 | All 6 filters applied simultaneously |
| Clear Filters | 6 | Clears 1–6 filter combinations, verifies baseline restored |
| Select article | 4 | One per status tab (parameterized over `articleStatus`) — click card → validate detail page matches card. Falls back to a different random article on detail-mismatch (up to 3 attempts) before failing. |
| Select author | 1 | Find article with Corresponding Author → validate detail page |
| Select DOI | 1 | Find article with DOI → validate detail page |
| Copy ID and DOI | 2 | Clipboard validation for Manuscript ID + DOI copy buttons |

**Filters available:** Journals, Submission date, Acceptance date, Published date, Agreement Applied, Affiliated organization

**Notable normalizations** in `PublicationPage`:
- **License suffix** (`Signed` / `Signature pending`) — Karger dev decorates the license string on the article card; `normalizeLicense()` strips the suffix at both card and detail capture sites so equality checks against the API succeed.
- **Copy icon DOM change** — buttons are now `<div class="article-card__copy-icon" title="Copy …">` (was `<button aria-label>`); `copyIdButton` / `copyDoiButton` use the `title` attribute.

---

### 3. Old vs New Articles (`tests/tools/allArticleOldVsNew.spec.ts`)

Compares the legacy (old UI) publications list against the new API for a given publisher site and exports a detailed Excel report.

**How it works:**
1. Loads all articles from the old UI in a single request (`pagesize=10000`)
2. Fetches all articles from the new API in parallel batches (100 per request, 20 concurrent, 4 statuses)
3. Compares both sets by title with 4 validation checks
4. Exports results to `src/data/downloadedFiles/<site-name>.xlsx`

**Validation checks:**

| Check | Description |
|---|---|
| `MISSING FROM NEW UI` | Article title exists in old UI but absent from the API |
| `MISSING FROM OLD UI` | Article title exists in API but absent from the old UI |
| `COUNT MISMATCH (old > api)` | Same title appears more times in old UI than API |
| `COUNT MISMATCH (api > old)` | Same title appears more times in API than old UI |
| Old UI Duplicates | Articles sharing the same title but with different publication UIDs |
| New UI Duplicates | Titles that appear more than once in the API response |

**Excel Output** — 4 sheets:

| Sheet | Contents |
|---|---|
| Summary | Site, generated timestamp, article counts, discrepancy and duplicate totals |
| Discrepancies | Type, Status, Title, Manuscript ID, Detail for every discrepancy |
| Old UI Duplicates | Title + UID per row for all duplicate-UID articles |
| New UI Duplicates | Title, count, manuscript ID, status for API duplicates |

```bash
npm run test:prod -- tests/tools/allArticleOldVsNew.spec.ts
```

> Note: The API enforces a maximum of 100 rows per request. Sites with 9,000+ articles take approximately 4–5 minutes to fetch.

---

### 4. Agreement Manager (`tests/AgreementManager.spec.ts`)

Tests publisher agreement management functionality with **47 dynamically generated tests**.

| Describe block | Tests | How they're generated |
|---|---|---|
| Filter Agreements | 6 | Active / Upcoming / Expired — every toggle combination. Per-row strict validation per Linear DND-172 — fetches `selectionType` from the listing API for each row when the rule needs it (Active-only, Expired-only, Active+Upcoming, Upcoming+Expired); skips the lookup for the deciding-date-independent filters (Upcoming-only, Active+Expired). |
| Search Agreements | 1 | Autocomplete search with no-result validation (`testtest`) |
| Add Agreement | 16 | One per entry in `agreementData.json` — covers all types, cap types, approval settings, cancelled (Cancel button + X button), invalid dates, expires-today. Status assertion uses the DND-172 rule with `data.decidingDate`. |
| Form Field Rules | 3 | Waiver Cap Type locked to Unlimited; Read & Publish + Waiver hide Discount field and save with `discount=100`. Discount visibility is a soft-warn (rules differ across envs); `validateAgreement` post-save covers correctness. |
| Sort Agreements | 8 | 4 columns × `ascending`/`descending`, validated against API with collation-tolerance |
| Pagination | 1 | Page count + navigation buttons validated against API |
| Required Fields Validation | 9 | `filledCount` 0–8 of 9 required fields — validates exact error count per missing field |
| Edit Agreement | 3 | One per `editStatus` (`valid`, `invalid`, `cancel`) — each validated against API |

**Data source:** `src/test-data/agreementData.json`

**Status rule (Linear DND-172)** applied throughout. **Deployed on both dev and staging** — confirmed by Birna:

| Status | Condition |
|---|---|
| Upcoming | `startDate > today` (deciding date irrelevant) |
| Expired | `endDate < today` **AND** `decidingDate === 'Accepted'` |
| Active | everything else |

The API field is `selectionType`; `setupAgreementDetails` and `getDecidingDateMap` map it to `decidingDate` for test consumers. `validateAgreementStatus` adds a post-save API assertion: whenever the expected status is `Expired`, it also fetches the listing API and asserts `selectionType === 'Accepted'`, so any server-side mis-store of the deciding-date field surfaces as a test failure.

**Expires-today copy (Linear DND-460)** — when `endDate === today`, the panel renders `Active (expires today)` instead of the previous off-by-one `Active (expires in 1 day)`. `validateExpirationTextIfActive` accepts only the literal `"today"` on that branch. Deployed on both envs.

**Capped Value render race** — Capped Value forms re-hydrate the status header slower than Unlimited / Capped Quota; `validateExpirationTextIfActive` waits (`expect(...).toContainText(/\d+|today/i, { timeout })`) before reading the widget's text content. Without this wait, three tests (AM-010, AM-013, AM-017) would flake.

---

### 5. Article Report (`tests/articleReport.spec.ts`)

Validates the Article Report page — date ranges, institutional agreement selection, status criteria, and Excel export. **10 tests** total.

| Test | Tests | Coverage |
|---|---|---|
| Full date range + IA | 3 | All 3 status criteria (Submitted/Accepted/Published) with earliest start date → today; validates summary totals and Excel download |
| Random date range + IA | 3 | All 3 status criteria with randomly generated valid date range; validates summary and Excel |
| No IA selected | 1 | Report without institutional agreement filter — summary and Excel still valid |
| Invalid date range | 1 | End date before start date — verifies error shown or Download button disabled |
| Same day range | 1 | Start equals end date — no error; report generates successfully |
| Future date range | 1 | Both dates in future — no error; empty or zero-count report |

**Status criterion inclusion rules:**

| Criterion | Submitted | Accepted | Published | Rejected |
|---|---|---|---|---|
| Submitted | ✓ | ✓ | ✓ | ✓ |
| Accepted | | ✓ | ✓ | |
| Published | | | ✓ | |

---

### 6. Invoice Management (`tests/invoiceManagement.spec.ts`)

Validates the publisher Invoice Management page (Action List). **12 tests** total across two describe blocks.

### Status Filtering (6 tests)

| Test | Coverage |
|---|---|
| Default tab is `All` on page load | Verifies the `All` tab is active and its badge is ≥ the sum of the five status tab counts (some envs have invoices in untracked statuses; mismatch is warned, not failed) |
| Filter by each status (5 tests) | One per status tab (`Accepted pending invoice`, `Invoice received`, `Payment pending`, `Payment completed`, `Cancelled`) — clicks the tab and asserts the footer renders ≥ 1 row, or empty-state if badge=0. Footer-vs-badge mismatches log a warning (Dev Karger has known inconsistencies) |

### Search Invoices (6 tests)

| Test | Coverage |
|---|---|
| Search by column (4 tests) | One per searchable column (`Article Title`, `Journal title`, `Manuscript ID`, `Invoice ID`) — picks a random non-empty value from the column, types it into the Search box, waits for the filter to apply, then asserts ≥ 1 visible row has the query in the target column. (`Author` was dropped — bootstrap-table doesn't reliably index the Author column on Dev) |
| Search with no matches displays empty state | Searches `"Testing101Automation"` (sentinel string); verifies the empty-state row renders + zero result rows |
| Clearing the search restores full list | Captures baseline visible row count → filters via a real column value → asserts filtered count ≤ baseline → clears the search → asserts visible row count restores to baseline |

**DRY/SRP design:** The 4 column-search tests share a single page-object composer `applyColumnFilter(headerText)` — picks a value, types it, waits for the filter, returns `{ columnIndex, query }`. Each public method on `InvoiceManagementPage` has one responsibility; column-index resolution, cell-text extraction, random picking, and filter-apply waiting live in dedicated private helpers.

**Header lookup is i18n-tolerant:** `getColumnIndexByHeader` normalizes header strings by stripping non-alphanumeric chars, so both `"Journal title"` (Dev) and the broken Staging caption `"[[TranslationNotFound:journaltitle]]"` resolve to the same column. The i18n leak on Staging is a separate frontend bug, not a test concern.

**Footer-vs-visible-count behaviour:** bootstrap-table's `Showing X of N` footer does NOT update when search filters rows on this page — it reports the dataset total, not the filtered count. All search-related assertions use the visible row count instead.

**Locator strategy:** Active-panel-aware locators (`div.tab.active div.fixed-table-body`) so the same selectors work for any selected tab.

---

### 7. Journal Manager (`tests/JournalManager.spec.ts`)

Validates journal data displayed in the web UI against source Excel files.

| Coverage | Description |
|---|---|
| Data validation | Reads journal records from Excel and cross-checks each field in the web UI |
| Status management | Active / Inactive status toggling and persistence |
| Collection placement | Validates collection grouping and ordering |

**Data source:** Excel files in `src/data/files/`

---

### 8. License PDF Download (`tests/licenseManagement.spec.ts`)

Batch downloads license agreement PDFs using IDs from an Excel file, with resilient retry logic.

**Features:**
- Reads license IDs from `src/data/files/ChronosHubIDs.xlsx`
- Downloads in batches of 5 with 2-second delay between batches
- Exponential backoff retry — up to 5 attempts per file
- Skips already-downloaded files automatically
- Continuous retry loop until all files succeed or max loops reached
- Reports file sizes and per-file status

**Output:** `src/data/downloadedFiles/`

```bash
npm run test:staging -- tests/licenseManagement.spec.ts
```

---

### 9. SFTP Upload (`tests/tools/sftpUpload.spec.ts`)

Uploads downloaded PDFs to a configured SFTP server in parallel batches.

**Features:**
- Connects using SFTP credentials from `.env`
- Checks remote server for existing files — skips duplicates
- Parallel uploads in batches of 10
- Pre/post upload file count verification
- Detailed per-file progress and final summary

**Prerequisites:** PDFs in `src/data/downloadedFiles/` and SFTP credentials in `.env`

```bash
npm run test:staging -- tests/tools/sftpUpload.spec.ts
```

---

### 10. API Tests (`tests/tools/api.spec.ts`)

Direct API endpoint tests for CRUD operations and response validation, using `ApiHelper` with the configured environment's API base URL.

---

### 11. Timezone Tests (`tests/tools/timezone.spec.ts`)

Runs core flows in three timezones (`Europe/Copenhagen`, `Asia/Manila`, `Pacific/Honolulu`) using Playwright's `test.use({ timezoneId })`. Validates that all dates displayed in the app — datepickers, table date columns, agreement form date fields, and the agreement panel `Last updated:` value — render as the **UTC calendar date** regardless of the runner's local timezone, and that datepicker output sends midnight UTC (`T00:00:00Z`) on save. Catches `Date.parse` and timezone-boundary regressions.

---

### 12. Lifecycle audit (`tests/tools/checkLifecycle.spec.ts`)

Walks every Published article via the API and reports lifecycle date violations (e.g. acceptance date before submission, publish date before acceptance). Resumes from a checkpoint file after interruptions. Used for prod data hygiene.

---

### 13. Article cache builder (`tests/tools/fetchArticleCache.spec.ts`)

Fetches every article from the API (all statuses) and writes a local JSON cache at `src/data/generated/article-cache-{profileId}.json`. Used by the Old-vs-New and lifecycle audits to avoid repeated live API calls. Strategy: year pre-check, then month-by-month chunking to stay under API offset/row caps.

---

## Utilities

### Logger (`src/utils/logger.ts`)

Timestamped console logger used throughout all page objects and tests.

```typescript
Logger.info('Articles loaded', { count: 324 })
Logger.warn('Discrepancy found', { title })
Logger.error('Request failed', { status: 400 })
Logger.debug('Payload', { data })  // Only when DEBUG=true in env
```

Output format: `[2026-04-01T12:52:20.230Z] [INFO] message`

---

### Excel Utils (`src/utils/excelUtils.ts`)

```typescript
// Read sheet as array of objects
const rows = readExcelFile('file.xlsx', 'Sheet1', 0)

// Read sheet as a key → value map
const map = readExcelAsMap('file.xlsx', 'Sheet1', 'keyColumn', 'valueColumn')

// Write data to a sheet
writeExcelFile('output.xlsx', 'Sheet1', dataArray)
```

---

### PDF Downloader (`src/utils/pdfDownloader.ts`)

```typescript
const downloader = new PDFDownloader(endpoint, downloadDir, {
  maxRetries: 5,
  batchSize: 5,
  delayBetweenBatches: 2000
})

const { succeeded, failed } = await downloader.downloadWithRetryLoop(
  request,
  licenseIDs,
  maxLoops
)
```

---

### SFTP Uploader (`src/utils/sftpUploader.ts`)

```typescript
const uploader = new SftpUploader(config, remotePath)

const { succeeded, failed, skipped } = await uploader.uploadDirectory(
  localDir,
  skipExisting,
  batchSize,
  progressCallback
)
```

---

## Reporting

The reporter config is **CI-aware** (`playwright.config.ts`):
- **In CI** (when `process.env.CI === 'true'`): `list` + `blob` + `json` reporters. The blob reports from all 8 matrix jobs are merged in the `merge-reports` job into a single `playwright-report` HTML artifact.
- **Locally**: `list` + `allure-playwright` + `html` reporters.

### Playwright HTML Report (local)
```bash
npm run test:report
```
Opens `playwright-report/index.html` — includes test results, failure screenshots, videos, and traces.

### Allure Report (local only — not generated in CI)
```bash
npm run allure:report      # generate + open
npm run allure:generate    # generate only
npm run allure:open        # open existing report
```

---

## CI/CD Pipeline

The pipeline runs automatically on GitHub Actions.

### Triggers

| Trigger | When |
|---|---|
| Scheduled | **Monday – Friday at 6:00 AM Philippine Time** (cron `0 22 * * 0-4` UTC) |
| Manual | Via the Actions tab → **Run workflow** |

> There is intentionally **no push trigger** — merges to `main`/`master`/`develop` do not auto-run the suite. Use the manual trigger when you need an on-demand run.

### Pipeline Structure

A matrix strategy runs **8 test jobs in parallel** (4 suites × 2 environments), preceded by 2 parallel auth jobs and followed by a single merge job that consolidates all eight per-job reports into one HTML artifact:

```
  ┌─────────────────────────────────────────────────────────┐
  │  save-auth  [matrix: STAGING | DEV]  — 2 parallel jobs  │
  │    Login → save auth state → upload auth-state artifact │
  └──────────────────────┬──────────────────────────────────┘
                         │  needs: save-auth
  ┌──────────────────────▼──────────────────────────────────┐
  │  run-tests  [matrix: STAGING | DEV] × [4 suites]        │
  │  — 8 parallel jobs                                      │
  │                                                         │
  │  [STAGING] Agreement Manager   [DEV] Agreement Manager  │
  │  [STAGING] Article List        [DEV] Article List       │
  │  [STAGING] Article Report      [DEV] Article Report     │
  │  [STAGING] Invoice Management  [DEV] Invoice Management │
  │                                                         │
  │  Each job:                                              │
  │    • Downloads env-specific auth state                  │
  │    • DEV jobs: health-check curl retry before running   │
  │    • Runs spec file with CI reporter (list+blob+json)   │
  │    • Uploads stats, results.json, blob-report           │
  └──────────────────────┬──────────────────────────────────┘
                         │  needs: run-tests
  ┌──────────────────────▼──────────────────────────────────┐
  │  merge-reports                                          │
  │    Downloads all 8 blob-report-* artifacts              │
  │    Runs: npx playwright merge-reports --reporter html   │
  │    Uploads the consolidated `playwright-report`         │
  │    (the keeper — 30-day retention, single HTML)         │
  └──────────────────────┬──────────────────────────────────┘
                         │  needs: run-tests
  ┌──────────────────────▼──────────────────────────────────┐
  │  notify-slack                                           │
  │    Downloads all 8 stats + results artifacts            │
  │    Posts consolidated summary to Slack                  │
  │    Uploads Test_Case_Documentation_<date>.xlsx          │
  └─────────────────────────────────────────────────────────┘
```

### Slack Notifications

A single consolidated message is sent to the team Slack channel after every pipeline run, with one block per suite showing both environments:

```
🎭 Playwright Test Results

Agreement Manager
  ✅ [STAGING]  ✅ 47  ❌ 0  🟡 0  ⏩ 0
  ✅ [DEV]      ✅ 47  ❌ 0  🟡 0  ⏩ 0

Article List
  ✅ [STAGING]  ✅ 129  ❌ 0  🟡 0  ⏩ 0
  ✅ [DEV]      ✅ 129  ❌ 0  🟡 0  ⏩ 0

Article Report
  ✅ [STAGING]  ✅ 10  ❌ 0  🟡 0  ⏩ 0
  ✅ [DEV]      ✅ 10  ❌ 0  🟡 0  ⏩ 0

Invoice Management
  ✅ [STAGING]  ✅ 12  ❌ 0  🟡 0  ⏩ 0
  ✅ [DEV]      ✅ 12  ❌ 0  🟡 0  ⏩ 0

──────────────────────────────────────────
Branch: main  |  Triggered by: schedule
Run: https://github.com/.../actions/runs/...
```

`@channel` is included at the top of the message only when one or more suites have failures.

### Artifacts

The only **user-facing** artifact is the consolidated `playwright-report`. Everything else is intermediate plumbing between jobs and expires within a day.

| Artifact | Produced by | Contents | Kept for | Role |
|---|---|---|---|---|
| **`playwright-report`** | `merge-reports` | One consolidated Playwright HTML report combining all 8 matrix jobs (full navigation + per-test traces inline) | **30 days** | **The keeper** |
| `auth-state-{env}` | `save-auth` | Saved storageState consumed by `run-tests` | 1 day | Internal |
| `stats-{suite}-{env}-{run}` | `run-tests` | JSON pass/fail/flaky/skip counts, consumed by `notify-slack` | 1 day | Internal |
| `results-{suite}-{env}-{run}` | `run-tests` | Full Playwright JSON results, consumed by `notify-slack` for the xlsx merge | 1 day | Internal |
| `blob-report-{suite}-{env}-{run}` | `run-tests` | Binary blob report, consumed by `merge-reports` | 1 day | Internal |

Suite IDs: `agreement`, `articles`, `article-report`, `invoice` | Environment IDs: `staging`, `dev`

**No Allure in CI** — the `allure-playwright` reporter is local-only (see `playwright.config.ts`); each test run still produces `allure-results/` on your machine for `npm run allure:report`, but the CI pipeline neither generates nor uploads Allure HTML.

**No `test-failures-*` artifact** — failure traces, screenshots, and videos are embedded in the consolidated `playwright-report` HTML, so a separate artifact would just duplicate them.

### GitHub Secrets Setup

**Repo → Settings → Secrets and variables → Actions → New repository secret**

| Secret | Description |
|---|---|
| `STAGING_BASE_URL` | Staging environment base URL |
| `STAGING_APP_USERNAME` | Staging login username |
| `STAGING_APP_PASSWORD` | Staging login password |
| `STAGING_API_BASE_URL` | Staging API base URL |
| `STAGING_API_KEY` | Staging API key |
| `STAGING_API_PROFILE_ID` | Staging API profile ID |
| `STAGING_API_USER_ID` | Staging API user ID |
| `STAGING_SFTP_ADDRESS` | Staging SFTP server address |
| `STAGING_SFTP_USERNAME` | Staging SFTP username |
| `STAGING_SFTP_PASSWORD` | Staging SFTP password |
| `STAGING_SFTP_REMOTE_PATH` | Staging SFTP remote upload path |
| `DEV_BASE_URL` | Dev environment base URL |
| `DEV_APP_USERNAME` | Dev login username |
| `DEV_APP_PASSWORD` | Dev login password |
| `DEV_API_BASE_URL` | Dev API base URL |
| `DEV_API_KEY` | Dev API key |
| `DEV_API_PROFILE_ID` | Dev API profile ID |
| `DEV_API_USER_ID` | Dev API user ID |
| `DEV_SFTP_ADDRESS` | Dev SFTP server address |
| `DEV_SFTP_USERNAME` | Dev SFTP username |
| `DEV_SFTP_PASSWORD` | Dev SFTP password |
| `DEV_SFTP_REMOTE_PATH` | Dev SFTP remote upload path |
| `SLACK_BOT_TOKEN` | Slack Bot User OAuth Token (`xoxb-...`) |
| `SLACK_CHANNEL_ID` | Slack channel ID for notifications |

### Adding a New Test Suite

1. Create your spec file under `tests/`
2. Add a new entry to the `suite` matrix in `run-tests` in `.github/workflows/playwright.yml`:
   ```yaml
   - { label: My Suite, id: my-suite, file: tests/mySuite.spec.ts, grep: My Suite Tests }
   ```
3. The `notify-slack` job automatically includes it — add the suite label to the `suites` array in the Node.js Slack script.

---

## Best Practices

1. **Page Objects only** — Never interact with locators directly in test files
2. **Use fixtures** — Inject page objects via `base.fixture.ts`; never instantiate pages manually in tests
3. **Log key steps** — Use `Logger.info/warn/error` for important actions and data points
4. **Data-driven tests** — Store test inputs in `src/test-data/` (JSON) or `src/data/files/` (Excel)
5. **Auth state caching** — Always run `auth:save` first; never re-login inside tests
6. **Parametrize broadly** — Loop over test data arrays for comprehensive coverage with minimal code
7. **Environment variables only** — Never hardcode URLs, credentials, or IDs
8. **Check the merged Playwright report** for individual failures (CI artifact). Allure is available **locally only** for trends.
9. **`acs/` is off-limits** — only modify files under `publisher/`. The sibling ACS project has its own owner and pipeline.

---

**Framework Version:** 1.4.0 | **Playwright:** 1.58 | **TypeScript:** 5.9 | **CI:** GitHub Actions — matrix 4 suites × 2 envs + `merge-reports` consolidation job

---

## Test Documentation

Full test case catalogue is maintained in `publisher/Test_Case_Documentation.xlsx`.

| Sheet | Suite | Test Count |
|---|---|---|
| Test Cases Summary | Per-suite + per-describe-block rollup | — |
| Agreement Manager | `tests/AgreementManager.spec.ts` | 47 |
| Article List | `tests/allArticle.spec.ts` | 129 |
| Article Report | `tests/articleReport.spec.ts` | 10 |
| Invoice Management | `tests/invoiceManagement.spec.ts` (12 implemented; 37 planned) | 37 |
| **Grand total** | | **223** |

Each suite sheet shares a 7-column structure (`Test ID | Describe Block | Test Name | Preconditions | Test Steps | Expected Result | Environments`) with rotating pastel fills per describe block. Update via the `xlsx` skill (openpyxl) so column widths and formatting are preserved — see [`CLAUDE.md`](../CLAUDE.md) for conventions.

---

## AI Agent Skills

Curated skill packs are installed via [`autoskills`](https://www.npmjs.com/package/autoskills):

| Skill | Where to use |
|---|---|
| `playwright-best-practices` | Writing/debugging tests, flaky tests, locators, fixtures, CI/CD |
| `nodejs-best-practices`, `nodejs-backend-patterns` | Node design, async patterns, API design |
| `typescript-advanced-types` | Generics, conditional/mapped types, utility types |
| `accessibility`, `frontend-design`, `seo` | Frontend quality and a11y audits |

Canonical content lives in `.agents/skills/`; Claude Code auto-discovers `.claude/skills/`. Regenerate with `npx autoskills -y`. The project-level [`CLAUDE.md`](CLAUDE.md) is auto-loaded each session and documents the conventions, branch workflow, and skill index.
