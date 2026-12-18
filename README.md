# Automation-Frontend — Adding Tests Guide

This monorepo contains two independent Playwright + TypeScript test suites:

| Project | Path | What it tests |
|---------|------|---------------|
| **Publisher** | `./publisher/` | ChronosHub publisher admin frontend (agreements, articles, journals, invoices…) |
| **ACS** | `./acs/` | American Chemical Society manuscript submission workflows (per-journal, per-type) |

Each project has its own `package.json`, `playwright.config.ts`, and `.env`. Always `cd` into the project folder before running commands.

---

## Publisher

### Project layout (relevant paths)

```
publisher/
  src/
    pages/admin/          One class per admin page (extends BasePage)
    fixtures/
      base.fixture.ts     Wires every page object into Playwright fixtures
    helpers/              ApiHelper, AuthHelper, TestHelper, Endpoint
    data/
      testData.ts         Shared constants (statuses, sort options, date formats…)
      test-data/          JSON files for parameterised tests
    config/
      environment.config.ts  EnvironmentManager singleton (baseUrl, auth, dateFormat…)
  tests/
    Authentication/
      save-auth.spec.ts   Run once to save .auth/state.json
    *.spec.ts             One file per feature module
    tools/                On-demand / non-CI specs
  Test_Case_Documentation.xlsx   Canonical test-case spec + CI status tracker
```

### Step-by-step: adding a test to an existing suite

1. **Open the spec file** for the relevant module (e.g. `tests/AgreementManager.spec.ts`).

2. **Pick the next free Test ID** from `Test_Case_Documentation.xlsx` (e.g. `AM-048`).

3. **Write the test** using the existing fixture imports:

   ```ts
   import { test, expect } from '../src/fixtures/base.fixture'

   test.describe('My describe block', () => {
     test('My test name', { tag: '@AM-048' }, async ({ agreementManagerPage }) => {
       await agreementManagerPage.navigateWithAuth()
       // ... actions and assertions
     })
   })
   ```

   - Use the fixture that matches the page you need (`agreementManagerPage`, `publicationPage`, `journalManagerPage`, `invoiceManagementPage`, etc.).
   - Start every test with `navigateWithAuth()` — never navigate raw.
   - Use `TestHelper` for random data and date formatting.
   - For parameterised tests, compute the tag from the loop index:
     ```ts
     for (const [i, item] of data.entries()) {
       const tag = `@AM-${String(48 + i).padStart(3, '0')}`
       test(`Test ${item.name}`, { tag }, async ({ agreementManagerPage }) => { ... })
     }
     ```

4. **Add the page object** to `base.fixture.ts` only if the test needs a page that is not already wired. Copy the pattern of any existing entry:

   ```ts
   myNewPage: async ({ page }, use) => {
     await use(new MyNewPage(page))
   },
   ```

5. **Create a new page object** (if needed) in `src/pages/admin/MyNewPage.ts`:

   ```ts
   import { BasePage } from '../BasePage'

   export class MyNewPage extends BasePage {
     constructor(page: Page) {
       super(page)
       this.url = '/admin/my-new-path'
     }
     // async methods — locate, act, assert
   }
   ```

6. **Update Test_Case_Documentation.xlsx**:
   - Add a row on the matching suite sheet with the new Test ID, describe block, test name, preconditions, steps, expected result, and environments.
   - Increment the per-block count and the grand total on the `Test Cases Summary` sheet.
   - Follow the formatting rules: pastel row fill matching the describe block's colour rotation; bold dark-blue header on new describe blocks.

7. **Verify locally**:

   ```bash
   cd publisher
   npm run auth:save          # skip if .auth/state.json is fresh
   npx playwright test tests/AgreementManager.spec.ts -g "My test name"
   ```

### Adding a new suite file

1. Create `tests/MySuite.spec.ts` with a fresh suite prefix (e.g. `MS`).
2. Add a new sheet to `Test_Case_Documentation.xlsx` with the standard column structure (A–G) and a new section in `Test Cases Summary` above the grand total.
3. Add the suite to `.github/workflows/playwright.yml` if it should run in CI.

### Environment-aware patterns

```ts
import { envConfig } from '../src/config/environment.config'

const env = envConfig.getEnvironment()          // 'staging' | 'dev' | 'prod'
const dateFormat = envConfig.getDateFormat()    // 'DD/MM/YYYY' | 'MM/DD/YYYY'
```

For UTC date comparisons against the API, use `formatUTCToDisplay(iso)` (defined in `AgreementManagerPage`) — never `new Date()` directly as it returns local time and fails near UTC midnight.

### Common commands

```bash
cd publisher
npm run auth:save            # refresh stored login session
npm run test:staging         # full suite on staging
npm run test:dev             # full suite on dev
npx playwright test tests/AgreementManager.spec.ts          # one file
npx playwright test -g "@AM-048"                            # by tag
npx playwright show-trace test-results/.../trace.zip
npm run allure:report        # open Allure report
```

---

## ACS

### Project layout (relevant paths)

```
acs/
  tests/system/
    specs/
      auth/                         login.spec.ts
      authenticated/
        batch0/                     7 journals (AM, ES, JA, JF, JO, OL, SE)
          am/                       acs-am-full-submission.spec.ts
          am/                       acs-am-minimal-submission.spec.ts
          am/                       acs-am-validation.spec.ts
          es/, ja/, jf/, jo/, ol/, se/   same pattern
        batchA/                     1 journal (EA)
          ea/                       same 3 specs
        sections/                   cross-journal section tests
      ingestion-tests/              post-submission ingestion (one file per journal)
      mocking/                      API mocking tests
      workflows/                    workflow tests
    pages/
      BasePage.ts
      submission/                   One class per submission section + manuscript type
    helpers/
      journal-setups/
        ACSTestSetup.ts             setupTest / teardownTest / startNetworkCapture
    fixtures/
      config/
        journal-titles.ts           Journal code constants (AM, EA, ES, …)
        <journal>-config.ts         Per-journal manuscript configs
      types/
        interfaces.ts               ACSFixtures interface (extends base Playwright test)
        types.ts                    ManuscriptConfig, Editor, Affiliation, etc.
    utils/
      PageManager.ts                Central accessor for all page objects
      logger.instance.ts            Logger singleton
```

### Step-by-step: adding a test to an existing journal spec

1. **Open the spec** for the target journal and type (e.g. `tests/system/specs/authenticated/batch0/am/acs-am-full-submission.spec.ts`).

2. **Import and use the custom test fixture**:

   ```ts
   import { test } from '@/system/fixtures/types/interfaces'
   import { ACSTestSetup } from '@/system/helpers/journal-setups/ACSTestSetup'
   import { logger } from '@/system/utils/logger.instance'

   test.describe('AM — Full Submission', () => {
     let ctx: ACSTestContext

     test.beforeEach(async ({ page }) => {
       ctx = await ACSTestSetup.setupTest(page, 'AM')
     })

     test.afterEach(async () => {
       await ACSTestSetup.teardownTest(ctx)
     })

     test('Submit article with all required fields', { tag: '@am_full_new_test' }, async ({ page }) => {
       const { pageManager } = ctx
       // ... actions via pageManager
       logger.info('Starting submission')
     })
   })
   ```

3. **Add a new journal** (if needed):

   a. Create `tests/system/fixtures/config/<journal>-config.ts` modelled on `am-config.ts`:
      ```ts
      export const ACS_EA_MANUSCRIPT_CONFIGS: ManuscriptConfig[] = [
        { type: 'Article', required_sections: ['Abstract', 'Introduction', 'Methods'] },
        // ...
      ]
      ```

   b. Export it from `tests/system/fixtures/config/journal-configs.ts`.

   c. Add the journal code to `tests/system/fixtures/config/journal-titles.ts`.

   d. Create the spec files under `tests/system/specs/authenticated/batch<X>/<journal>/`:
      - `acs-<journal>-full-submission.spec.ts`
      - `acs-<journal>-minimal-submission.spec.ts`
      - `acs-<journal>-validation.spec.ts`

   e. Register a new Playwright project in `playwright.config.ts`:
      ```ts
      {
        name: '<journal>-submissions',
        grep: /@<journal>_/,
        dependencies: ['test-data-setup'],
        use: { storageState: 'tests/system/fixtures/auth/auth.json' },
      }
      ```

   f. Add npm scripts to `package.json` following the existing `test:<journal>:full` / `test:<journal>:validation` pattern.

4. **Network capture** (optional — for API response validation):

   ```ts
   const requests: NetworkRequest[] = []
   ACSTestSetup.startNetworkCapture(page, requests)
   // ... run the submission
   ACSTestSetup.stopNetworkCapture(page)
   // assert on requests[]
   ```

5. **Verify locally**:

   ```bash
   cd acs
   npm run test:auth-only           # refresh auth once
   npm run test:am                  # run all AM tests
   npx playwright test --grep "@am_full_new_test" --headed
   npx playwright test --debug      # open Playwright Inspector
   ```

### Adding a new section test

Section tests live in `tests/system/specs/authenticated/sections/`. They test individual form sections across journals.

1. Create `tests/system/specs/authenticated/sections/<section-name>.spec.ts`.
2. Import the relevant section page object from `pages/submission/`.
3. The `sections-tests` Playwright project in `playwright.config.ts` already points to this folder, so no config change is needed.

### Common commands

```bash
cd acs
npm run test:local               # all tests, headless
npm run test:local:headed        # all tests, headed
npm run test:auth-only           # setup auth only
npm run test:am                  # all AM specs
npm run test:es:full             # ES full-submission only
npm run test:es:validation       # ES validation only
npm run test:am:with-ingestion   # AM + ingestion tests
npm run test:sections            # all section tests
npm run test:validation          # all validation tests
npm run test:ci-like             # simulates CI pipeline order
npm run allure:generate          # generate Allure report
npx playwright test --debug      # Playwright Inspector
```

---

## CI/CD overview

The GitHub Actions pipeline (`.github/workflows/playwright.yml`) runs on push to `main`/`develop` and on a daily schedule:

```
save-auth  ──►  run-tests (matrix: 3 suites × 2 envs)
                    └── notify-slack  (uploads updated xlsx)
```

- Auth artifacts are uploaded by `save-auth` and downloaded by each `run-tests` job.
- Publisher test results produce `results.json` artifacts; `notify-slack` merges them into `Test_Case_Documentation.xlsx` and posts to Slack.
- ACS ingestion tests are gated by the `SKIP_INGESTION_TESTS` env variable.

See `.github/CI-CD-GUIDE.md` for a full walkthrough.
