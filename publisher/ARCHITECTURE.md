# ChronosHub Publisher — Playwright Frontend Automation Architecture

> Handoff document. Describes how the `publisher/` Playwright + TypeScript
> end-to-end automation framework is structured: its layered Page Object Model,
> and how it applies DRY and SOLID (especially the Single Responsibility
> Principle). Written to be used as standalone context by another reader.

## 1. What it is & tech stack

End-to-end UI automation for the **ChronosHub publisher frontend**, written in
**Playwright + TypeScript**. It lives in a **monorepo** alongside a sibling
`acs/` suite; all publisher work is isolated under `publisher/`. Tests run
headless against multiple environments (staging, dev, plus prod variants) on a
scheduled GitHub Actions pipeline.

The architecture is a **layered Page Object Model** with dependency-injected
fixtures, a shared abstract base class, path-aliased imports, and a strict
convention that separates *test intent* (specs) from *test mechanics* (page
objects).

## 2. Directory layout under `publisher/`

```
publisher/
├── playwright.config.ts        Env-driven timeouts; CI vs local reporter sets
├── tsconfig.json               Path aliases (@pages, @helpers, @utils, …)
├── .env                        Per-env secrets (STAGING_*, DEV_* prefixes)
├── src/
│   ├── pages/                  ── PRESENTATION LAYER (Page Object Model)
│   │   ├── BasePage.ts         Abstract base: shared UI primitives + auth
│   │   ├── LoginPage.ts, RoleSelectionPage.ts, JournalFinderPage.ts
│   │   └── admin/              One class per admin screen (Dashboard,
│   │                             AgreementManager, InvoiceList, Publication, …)
│   ├── components/             Reusable sub-page widgets (DataPageComponent, RequiredField)
│   ├── fixtures/
│   │   └── base.fixture.ts     Playwright fixtures = dependency injection + PageFactory
│   ├── helpers/                ── SERVICE LAYER (non-UI capabilities)
│   │   ├── ApiHelper.ts        API request context (setup/verify/oracle)
│   │   ├── AuthHelper.ts       Auth-state persistence
│   │   ├── TestHelper.ts       Date formatting/parsing utilities
│   │   ├── Endpoint.ts, payload.ts
│   │   └── types/              Domain type contracts (article.types, invoice.types)
│   ├── config/                 ── CONFIGURATION LAYER
│   │   ├── environment.config.ts   Singleton env manager (cwd-resilient loader)
│   │   ├── environment.types.ts
│   │   └── global-setup.ts / global-teardown.ts
│   ├── utils/                  ── UTILITY LAYER (pure, stateless helpers)
│   │   ├── logger.ts, excelUtils.ts, pdfDownloader.ts, sftpUploader.ts
│   │   └── priceComparison.ts, mismatchEvidence.ts, invoiceFormatAudit.ts
│   └── data/                   ── TEST DATA LAYER
│       ├── testData.ts         Env-aware fixtures (IA lists, status maps, sort orders)
│       └── menuItems.ts
└── tests/                      ── TEST LAYER (specs = orchestration only)
    ├── <suite>.spec.ts         CI suites: AgreementManager, allArticle, articleReport,
    │                             invoiceManagement, invoiceList, JournalManager, …
    ├── Authentication/save-auth.spec.ts   Logs in once, persists .auth/state.json
    └── tools/                  On-demand specs (NOT in CI matrix): audits, migrations,
                                  timezone checks, cache builders, SFTP uploads
```

The clean split between `pages/`, `helpers/`, `utils/`, `config/`, `data/`, and
`tests/` is the backbone of the SRP story — each directory is one axis of
responsibility.

## 3. The Page Object Model implementation

### `BasePage` — the abstract root (`src/pages/BasePage.ts`)

Every page object extends `abstract class BasePage`, which holds the
`protected page: Page` and `protected url` and exposes the **reusable UI
vocabulary** shared by all pages:

- **Navigation**: `navigate()`, `navigateWithAuth()` (rehydrates cookies +
  localStorage from saved state), `reload()`, `goBack()`.
- **Interaction primitives**: `click()`, `clickByText()`, `fill()`, `type()`,
  `selectDropdown()`, `toggleCheckbox()`, `performSearch()`.
- **Wait/poll helpers**: `waitForElementVisible()`, `pollForSearchResults()`
  (uses `expect.poll`), a `protected waitForPageReady()` **overridable hook**.
- **Assertion primitives**: `verifyUrl()`, `verifyElementVisible()`,
  `verifyElementText()`, etc.

This is the heart of DRY: no subclass reimplements "click this / wait for that /
assert visible." They inherit it.

### Concrete page objects — one class per screen

Each admin screen is a subclass. The pattern (e.g. `DashboardPage.ts`):

1. **Constructor sets `this.url`** via `super(page, url)` — so inherited
   `navigate()` just works — and **declares locators as `private readonly`
   fields**, centralizing selectors in one place.
2. **Overrides `waitForPageReady()`** with page-specific readiness (e.g. wait
   for the dashboard banner), extending the base without touching it — this is
   **Open/Closed + Liskov** in practice.
3. **Exposes intent-named methods** (`navigateToInvoiceList()`,
   `validatePage()`) that locate → act → assert.

Selectors never leak into specs; they live only inside their page object.

### Path aliases

`tsconfig.json` defines `@pages/*`, `@fixtures/*`, `@helpers/*`, `@config/*`,
`@utils/*`. Imports read as `@pages/admin/DashboardPage` instead of brittle
`../../../` chains — reinforcing the layered structure at the import level.

## 4. Fixtures = dependency injection (`src/fixtures/base.fixture.ts`)

Specs never do `new SomePage(page)`. Instead, `base.extend<PageFixtures>()`
wires every page object and helper as an injectable fixture. A test signature
like `async ({ dashboardPage, invoiceListPage }) => …` receives fully
constructed, page-bound objects. This is textbook **Dependency Inversion** —
specs depend on the fixture abstraction, not on concrete construction/lifecycle.

Two notable patterns:

- **`ApiHelper` fixture** manages its own lifecycle (`init()` before `use`,
  `dispose()` after), so tests get a ready API context and never worry about
  teardown.
- **`PageFactory` fixture** exposes `getPage(key)` returning a `ValidatablePage`
  (an interface requiring `validatePage()`). This powers data-driven navigation
  tests — e.g. `dashboard.spec.ts` loops over `menuItems`, clicks each, then
  calls `pageFactory.getPage(item.pageFixture).validatePage()`. The
  `ValidatablePage` interface is a small **interface-segregation** touch: the
  factory only cares that a page can validate itself.

## 5. DRY — where duplication is eliminated

- **UI mechanics** live once in `BasePage`; ~40 shared methods inherited by
  every page.
- **Env-aware test data** in `data/testData.ts` — the date format, IA lists,
  sort orders, and status maps branch on `envConfig.getEnvironment()`, so specs
  don't hardcode per-env values.
- **Domain-specific normalization is centralized**, not repeated at each
  comparison site. Examples baked into the page objects:
  `PublicationPage.normalizeLicense()` strips the dev-only ` Signed`/
  ` Signature pending` suffix at *both* capture points;
  `datesAreFormatEquivalent()` centralizes the DD/MM vs MM/DD tolerance.
- **API access** goes through one `ApiHelper` with a private `executeRequest()`
  wrapper handling context creation, response parsing, and disposal — every
  caller reuses it.
- **Config loading** is a single cwd-resilient loader (see §7) instead of
  scattered `dotenv` calls.

## 6. SOLID, with SRP as the spine

**Single Responsibility (SRP)** — each layer has exactly one reason to change:

| Layer | Sole responsibility | Changes when… |
|---|---|---|
| `pages/` | Drive & assert one UI screen | that screen's DOM/behavior changes |
| `helpers/` | Non-UI capabilities (API, auth, dates, PDF) | a service contract changes |
| `utils/` | Pure stateless transforms (logging, excel, price diff) | a computation changes |
| `config/` | Resolve environment + secrets | env wiring changes |
| `data/` | Supply test inputs | test data changes |
| `tests/` | Orchestrate a scenario | a scenario's intent changes |

Within a page object, methods are **atomic and single-purpose** —
`validateHeaderTotal()`, `validateTabCounts()`, `verifyTotalsPanelAbsent()`
each do one verification, rather than one god-method doing everything.

The other four principles show up concretely:

- **Open/Closed**: `BasePage.waitForPageReady()` is a hook subclasses override;
  the base is extended, never modified.
- **Liskov**: any page can stand in for `BasePage`; the `PageFactory` treats
  them uniformly through `ValidatablePage`.
- **Interface Segregation**: `ValidatablePage` exposes only `validatePage()` —
  consumers don't depend on the full page surface.
- **Dependency Inversion**: specs depend on injected fixtures/interfaces, not
  concrete `new` calls; `EnvironmentManager` is a **singleton** so all consumers
  depend on one abstraction over env resolution.

## 7. Environment abstraction (`src/config/environment.config.ts`)

`EnvironmentManager` is a singleton (`getInstance()`) that:

- **Resolves `.env` cwd-resiliently** — walks `process.cwd()` →
  `publisher/.env` → repo-root `.env`, so it loads whether run from the CLI (in
  `publisher/`), the VS Code Playwright extension (repo root), or CI.
- **Namespaces secrets by env prefix**: `getEnvVar('BASE_URL')` returns
  `STAGING_BASE_URL` or `DEV_BASE_URL` based on the active `ENVIRONMENT`. One
  code path, N environments.

Timeouts follow the same idea — they're env-driven in `playwright.config.ts`
(`actionTimeout`, `navigationTimeout = timeout × 2` in CI), never hardcoded in
page objects.

## 8. Spec convention (important for anyone editing tests)

The team follows a strict rule: **the spec body reads as get → act → verify
steps; the actual `expect()` assertions live inside atomic page-object verifier
methods** — not inline in the spec, and not buried in one giant orchestration
call.

You can see it in `invoiceList.spec.ts`: `beforeEach` navigates + loads, then
each `test` calls named verifiers like
`invoiceListPage.validateHeaderTotal(defaultResponse)`. The spec shows *what* is
being checked; the page object owns *how*.

Data-driven tests are generated in loops with computed IDs (e.g. `IL-005`,
`IL-006`…) to keep coverage broad without duplicating test bodies.

## 9. Test-case traceability (tags → xlsx → CI → Slack)

Every test carries a Playwright tag `@<SUITE>-<NNN>` (`@AM-001`, `@IL-003`, …).
This tag is the **join key** across three systems:

- `Test_Case_Documentation.xlsx` — the canonical spec, one row per test ID.
- Playwright's JSON reporter output.
- `scripts/update_test_case_status.py` — maps each result back to its xlsx row
  (Passed/Failed/Flaky/Not run) per environment.

CI (`.github/workflows/publisher.yml`) runs a **4-suite × 2-env matrix**, merges
blob reports into one HTML report, and posts a consolidated summary + the
filled-in xlsx to Slack.

---

**One-line summary:** *A layered Playwright/TypeScript POM — `BasePage`
centralizes all UI mechanics (DRY), one page-object-per-screen with private
locators and single-purpose verifier methods (SRP), fixtures provide
dependency-injected page objects and a `ValidatablePage` factory (DIP/ISP),
specs express intent while assertions live in page objects, and a singleton env
manager plus env-namespaced data make one codebase run cleanly across
staging/dev/prod.*
