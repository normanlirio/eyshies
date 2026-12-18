import { defineConfig, devices } from '@playwright/test';
import { BROWSER_ARGS, OSANO_HEADERS } from './tests/system/constants/browser-options';

const getBaseURL = () => {
  switch (process.env.ENV || 'local') {
    case 'production':
    case 'prod':
      return 'https://publish.acs.org/app/login?code=1000';
    case 'staging':
    case 'stage':
      return 'https://publishprep.acs.org/app/login?code=1000';
    default:
      return 'http://localhost:3000';
  }
};

const AUTH_STATE = {
  account1: 'tests/system/fixtures/auth/auth.json',
  account2: 'tests/system/fixtures/auth/auth-account2.json',
  account3: 'tests/system/fixtures/auth/auth-account3.json',
};

const account1Use = {
  ...devices['Desktop Chrome'],
  video: 'retain-on-failure' as const,
  screenshot: 'only-on-failure' as const,
  storageState: AUTH_STATE.account1,
  extraHTTPHeaders: OSANO_HEADERS,
  launchOptions: { args: BROWSER_ARGS },
};

const account2Use = {
  ...account1Use,
  storageState: AUTH_STATE.account2,
};

const account3Use = {
  ...account1Use,
  storageState: AUTH_STATE.account3,
};

// Setup projects that open their own dashboard contexts for a live scan need the
// same browser args the author projects get — see browser-options.ts.
const workflowScanUse = {
  ...devices['Desktop Chrome'],
  extraHTTPHeaders: OSANO_HEADERS,
  launchOptions: { args: BROWSER_ARGS },
};

const ciDeps = (deps: string[]) => (process.env.CI ? [] : deps);

const config = defineConfig({
  globalSetup: require.resolve('./tests/system/utils/global-setup.ts'),
  globalTeardown: require.resolve('./tests/system/utils/global-teardown.ts'),
  timeout: 150000,
  testDir: './tests/system',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ['html'],
    [
      'allure-playwright',
      { detail: true, outputFolder: 'allure-results', suiteTitle: false },
    ],
  ],
  workers: process.env.CI ? 3 : undefined,
  use: {
    baseURL: getBaseURL(),
    navigationTimeout: 150000,
    actionTimeout: 150000,
    storageState: AUTH_STATE.account1,
    trace: 'on-first-retry',
    video: 'on',
    screenshot: 'on',
  },
  expect: { timeout: 150000 },
  projects: [
    // ── Wave 1: Setup ────────────────────────────────────────────────────────
    {
      // One worker on purpose. The account 2 and account 3 pre-checks both
      // rotate through their ACS ID pool and both record the winner in the same
      // active-accounts.json — run in parallel, each reads the file before the
      // other has written it, so whichever finishes last silently drops the
      // other's rotation and downstream jobs keep using the broken account. It
      // also keeps three concurrent logins off the shared IdP (ssoimpl.acs.org).
      // Three serial logins cost ~1 min; a lost rotation costs the whole run.
      name: 'setup-auth',
      testDir: './tests/system/setup',
      testMatch: 'auth.setup.ts',
      workers: 1,
      use: {
        ...devices['Desktop Chrome'],
        video: 'retain-on-failure',
        screenshot: 'only-on-failure',
        launchOptions: { args: BROWSER_ARGS },
      },
    },
    {
      // Accounts 2 & 3 ONLY — the pair the workflow chain actually runs on.
      // Split out because `setup-auth` authenticates all three accounts in one
      // project, so a failure on account 1 fails that project and SKIPS every
      // dependent — the workflow chain included, even though it never touches
      // account 1. Account 1 is the one account with no ACS ID pool and no
      // self-heal, so it has no recovery path and blocks the chain when it flakes
      // (seen 2026-09-14: `page.goto` timed out on account 1 and workflow-setup
      // never ran).
      //
      // CI is deliberately unaffected: all five workflows still mint the
      // auth-state artifact with `--project=setup-auth` (all three accounts), and
      // ciDeps() makes these dependencies local-only. Same `use` block as
      // setup-auth, including workers: 1 — three concurrent logins on the shared
      // IdP is what that serialisation exists to prevent.
      name: 'setup-auth-workflow',
      testDir: './tests/system/setup',
      testMatch: 'auth.setup.ts',
      grep: /pre-check \+ authenticate/,
      workers: 1,
      use: {
        ...devices['Desktop Chrome'],
        video: 'retain-on-failure',
        screenshot: 'only-on-failure',
        launchOptions: { args: BROWSER_ARGS },
      },
    },
    {
      name: 'setup-data',
      testDir: './tests/system/setup',
      testMatch: 'testdata.setup.ts',
      use: {
        ...devices['Desktop Chrome'],
        headless: true,
        video: 'retain-on-failure',
        screenshot: 'only-on-failure',
        storageState: AUTH_STATE.account1,
      },
      dependencies: ciDeps(['setup-auth']),
    },

    // ── Wave 2: Parallel ─────────────────────────────────────────────────────
    {
      // API contract regression. No `dependencies` and no storageState on
      // purpose: these are read-only GETs, so the check must not be blocked by
      // a login — the thing it most needs to keep working is the day auth is
      // broken for everyone else.
      name: 'contracts',
      testDir: 'tests/system/specs/contracts',
      workers: 1,
    },
    {
      name: 'auth',
      testDir: 'tests/system/specs/auth',
      // Login and logout each have their own project (below) so they can be
      // pinned to one worker — they sign shared accounts in and out.
      testIgnore: ['**/logout.spec.ts', '**/login.spec.ts'],
      use: {
        ...devices['Desktop Chrome'],
        extraHTTPHeaders: OSANO_HEADERS,
        launchOptions: { args: BROWSER_ARGS },
      },
    },
    {
      // Every logout test signs a shared account in and out, and both the author
      // and reviewer accounts authenticate against the same IdP
      // (ssoimpl.acs.org). Run concurrently, one test's SSO single-logout pulls
      // the session out from under another's login — which surfaced as an SSO
      // redirect loop, or as /app/home rendering "Select Your Role" (still
      // signed in) instead of a signed-out page.
      //
      // What actually prevents that is `LOCKS.ACS_IDP` on the describe in
      // logout.spec.ts: it excludes these tests against login/registration/
      // profile-names/auth.setup too, which a worker count cannot do because it
      // is per-project. `workers: 1` is kept only as a cheap optimisation — with
      // every test in this file holding the same lock, extra workers would just
      // idle waiting for it. Neither mechanism crosses CI jobs; see acs-auth.yml.
      name: 'logout',
      testDir: 'tests/system/specs/auth',
      testMatch: '**/logout.spec.ts',
      workers: 1,
      use: {
        ...devices['Desktop Chrome'],
        extraHTTPHeaders: OSANO_HEADERS,
        launchOptions: { args: BROWSER_ARGS },
      },
    },
    {
      // Same rule as `logout`, and for the same reason: these tests sign the
      // shared author (`ACS`) and reviewer (`REVIEWER_ACS`) accounts in, and both
      // accounts live on one IdP (ssoimpl.acs.org), so concurrent sign-ins pull
      // sessions out from under each other.
      //
      // `login` and `logout` must never run at the same time as each other.
      // WITHIN one `playwright test` run that is guaranteed by `LOCKS.ACS_IDP`,
      // which both specs declare — locks exclude across projects, which is
      // precisely what this needs. ACROSS CI jobs it is not: acs-auth.yml runs
      // them as two separate jobs, so `needs: [logout]` there is still what keeps
      // them apart and must stay. `workers: 1` is the same cheap optimisation as
      // on `logout`.
      // Needs no setup project: it logs in itself, from a signed-out page.
      name: 'login',
      testDir: 'tests/system/specs/auth',
      testMatch: '**/login.spec.ts',
      workers: 1,
      use: {
        ...devices['Desktop Chrome'],
        extraHTTPHeaders: OSANO_HEADERS,
        launchOptions: { args: BROWSER_ARGS },
      },
    },
    {
      name: 'submissions',
      grep: /@submissions_article|@submissions_communication/,
      testDir: 'tests/system/specs/authenticated',
      testMatch: '**/acs-*.spec.ts',
      use: account1Use,
      workers: 3,
      dependencies: ciDeps(['setup-auth', 'setup-data']),
    },
    {
      name: 'submissions-setup',
      grep: /@submissions_article|@submissions_communication|@submissions_additions_and_corrections/,
      testDir: 'tests/system/specs/authenticated',
      testMatch: '**/acs-*-minimal-submission.spec.ts',
      use: account3Use,
      workers: 3,
      dependencies: ciDeps(['setup-auth', 'setup-data']),
    },
    {
      name: 'validations',
      testDir: 'tests/system/specs/authenticated',
      testMatch: '**/acs-*-validation.spec.ts',
      use: account1Use,
      workers: 3,
      dependencies: ciDeps(['setup-auth', 'setup-data']),
    },
    {
      name: 'sections',
      testDir: 'tests/system/specs/authenticated/sections',
      use: account1Use,
      workers: 3,
      dependencies: ciDeps(['setup-auth', 'setup-data']),
    },
    {
      // Author Dashboard. Runs as ACCOUNT 2, not account 1, because the suite
      // needs the submitted swimlanes populated: account 1 only ever submits,
      // so nothing decisions its manuscripts and its "Decision Made" column is
      // permanently empty (measured 2026-10-27: 0 / 188 / 0 / 0 / 1), which
      // would make the View Decision test a permanent skip.
      //
      // Account 2 over account 3 deliberately: account 3 is the one the
      // workflow chain's live scans resolve FIRST, so it is the busier of the
      // two. The draft tests create and delete their OWN uniquely-titled draft
      // and never touch a card they did not make, but keeping them off the
      // preferred workflow account keeps that true by construction.
      name: 'dashboard',
      testDir: 'tests/system/specs/authenticated',
      testMatch: '**/author-dashboard.spec.ts',
      use: account2Use,
      // One worker, because the "Awaiting Submission count" test reads that
      // counter as a baseline while two sibling tests move it by creating and
      // deleting their own drafts. `fullyParallel` is on globally, so without
      // this they would race. Preferred over `test.describe.serial`, which
      // would also make one flaky board load skip every test after it.
      workers: 1,
      dependencies: ciDeps(['setup-auth']),
    },
    {
      name: 'profile',
      testDir: 'tests/system/specs/profile',
      use: account1Use,
      dependencies: ciDeps(['setup-auth']),
    },
    {
      // Manuscript checker (/app/manuscript-checker?journal=acs-<code>) — one
      // check per batch0 journal plus a three-journal check. Each test uploads
      // a manuscript and waits on the external scoring service, so the specs
      // raise their own timeout.
      name: 'manuscript-checker',
      testDir: 'tests/system/specs/manuscript-checker',
      use: account1Use,
      workers: 3,
      dependencies: ciDeps(['setup-auth']),
    },
    {
      // Maintenance sweep, local + on demand only (npm run test:profile-names):
      // resets every pool account's profile name to "Automation QA" after ACS
      // refreshes the staging database. Deliberately NOT in any CI workflow.
      //
      // Needs no setup project — it signs into each pool account itself, which
      // is also why it is single-worker: they share one IdP, so concurrent
      // sign-ins pull sessions out from under each other (same as login/logout).
      name: 'profile-names',
      testDir: 'tests/system/specs/maintenance',
      testMatch: '**/profile-names.spec.ts',
      workers: 1,
      use: {
        ...devices['Desktop Chrome'],
        extraHTTPHeaders: OSANO_HEADERS,
        launchOptions: { args: BROWSER_ARGS },
        // Explicitly empty, not just omitted: leaving it out inherits the global
        // `use.storageState` (account 1), so each account would start its sign-in
        // carrying account 1's session.
        storageState: { cookies: [], origins: [] },
      },
    },
    {
      name: 'mocking',
      testDir: 'tests/system/specs/mocking',
      use: {
        ...devices['Desktop Chrome'],
        storageState: AUTH_STATE.account1,
        launchOptions: {
          args: [
            '--disable-blink-features=AutomationControlled',
            '--disable-web-security',
          ],
        },
      },
      dependencies: ciDeps(['setup-auth']),
    },
    // ── Wave 3: Workflow chain ────────────────────────────────────────────────
    {
      // Submits fresh manuscripts (unsubmit + reject slots) so ids aren't reused.
      // NOT an automatic dependency — run it explicitly (npm run test:workflow-submissions)
      // when you want to refresh ids; workflow-setup then reads the pending files.
      name: 'workflow-submissions',
      testDir: 'tests/system/setup',
      testMatch: 'workflow.submissions.ts',
      use: account3Use,
      dependencies: ciDeps(['setup-auth-workflow']),
    },
    {
      // Resubmit rejected manuscripts (Start Resubmission in "Decision Made").
      // Shared setup: seeds the resubmission-ingestion test AND records each
      // journal's revisionMscId for the revision workflow. Run AFTER the reject
      // flow. Manual step like workflow-submissions — not an automatic dependency.
      name: 'workflow-resubmissions',
      testDir: 'tests/system/setup',
      testMatch: 'workflow.resubmissions.ts',
      use: account3Use,
      dependencies: ciDeps(['setup-auth-workflow']),
    },
    {
      // Mirrors workflow-resubmissions, but for manuscripts under an Immediate
      // Major Revision decision (Start Revision instead of Start Resubmission).
      name: 'workflow-revision-submissions',
      testDir: 'tests/system/setup',
      testMatch: 'workflow.revision-submissions.ts',
      use: account3Use,
      dependencies: ciDeps(['setup-auth-workflow']),
    },
    {
      name: 'workflow-setup',
      testDir: 'tests/system/setup',
      testMatch: 'workflow.setup.ts',
      use: account3Use,
      dependencies: ciDeps(['setup-auth-workflow']),
    },
    {
      name: 'workflow-unsubmit',
      testDir: 'tests/system/setup',
      testMatch: 'workflow.unsubmit.ts',
      // One worker: the spec shares a single Scholar1 editor session via
      // beforeAll (Scholar1 permits one editor login at a time). It used to get
      // that from describe.serial, which also SKIPPED every journal after the
      // first failure — hiding seven journals behind one. workers: 1 keeps the
      // shared session without the skip-on-failure behaviour.
      workers: 1,
      use: account3Use,
      dependencies: ciDeps(['workflow-setup']),
    },
    {
      // Full self-contained workflow suite (unsubmit + verify + reject + verify).
      // Used by the local npm scripts (test:workflows:*, test:workflow-reject:fresh:*)
      // which select subsets via --grep. SKIP_S1_* let those scripts drop the
      // spec's own S1 mutation when a setup project already performed it.
      name: 'workflows',
      testDir: 'tests/system/specs/workflows',
      testMatch: '**/*-workflows.spec.ts',
      grepInvert: (() => {
        const skip = [];
        if (process.env.SKIP_S1_UNSUBMIT) skip.push('should unsubmit');
        if (process.env.SKIP_S1_REJECT) {
          skip.push('should immediate reject');
          skip.push('should appear.*after reject');
        }
        return skip.length ? new RegExp(skip.join('|')) : undefined;
      })(),
      use: account3Use,
      workers: 1,
      // workflow-revision, not workflow-unsubmit: this suite's 8 "after
      // revision" tests verify a decision only that setup commits, and it pulls
      // unsubmit -> workflow-setup in behind it. Before 2026-12-11 those 8
      // verified a step no local script ran, so they could not pass.
      dependencies: process.env.CI ? [] : ['workflow-revision'],
    },
    {
      // CI verify-only slice, mirrors workflow-reject-dashboard.
      // The unsubmit itself runs in the workflow-unsubmit setup project/job.
      //
      // workers: 3 to match workflow-reject-dashboard, which runs the identical
      // shape of work (one read-only "did it land in the right column" check per
      // journal, all on account3's stored session) and has been on 3 all along.
      // Each journal lives in its own spec file with its own describe.serial
      // group, so serial ordering within a journal is preserved while the eight
      // files spread across workers.
      name: 'workflow-unsubmit-dashboard',
      testDir: 'tests/system/specs/workflows',
      testMatch: '**/*-workflows.spec.ts',
      grep: /should appear.*after unsubmit/,
      use: account3Use,
      workers: 3,
      dependencies: process.env.CI ? [] : ['workflow-unsubmit'],
    },
    {
      name: 'workflow-reject-resubmit',
      testDir: 'tests/system/setup',
      testMatch: 'workflow.reject.ts',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ciDeps(['workflow-setup']),
    },
    {
      // Immediate Major Revision setup — mirrors workflow-reject-resubmit.
      // Validated against all 8 journals on 2026-12-11; the steps were live all
      // along, nothing local ran them (the "currently skipped" this comment used
      // to claim had no `.skip` behind it).
      //
      // Chained after workflow-unsubmit rather than straight off workflow-setup,
      // so a local run is setup -> unsubmit -> revision -> workflows in ONE
      // invocation. That ordering is load-bearing twice over:
      //
      //  - Scholar1 allows one editor session at a time, and both setups take
      //    LOCKS.SCHOLAR1_EDITOR. An explicit chain settles the order instead of
      //    leaving two sibling dependencies to the lock.
      //  - workflow-setup's census REWRITES revisionMscId positionally (3rd
      //    distinct dashboard card — AuthorDashboard.ts:859-868), so it
      //    clobbers whatever workflow-revision recorded. Splitting the two
      //    across separate `playwright test` invocations therefore destroys the
      //    previous invocation's record and the verify skips or hunts a
      //    manuscript nobody revised (measured 2026-12-11: 6 skipped, 1 false
      //    failure). One invocation = one census = records that survive.
      name: 'workflow-revision',
      testDir: 'tests/system/setup',
      testMatch: 'workflow.revision.ts',
      use: workflowScanUse,
      dependencies: ciDeps(['workflow-unsubmit']),
    },
    {
      // Immediate Transfer setup — mirrors workflow-revision. Not a CI dependency yet.
      name: 'workflow-transfer',
      testDir: 'tests/system/setup',
      testMatch: 'workflow.transfer.ts',
      use: workflowScanUse,
      dependencies: ciDeps(['workflow-setup']),
    },
    {
      // Author-side half of the transfer flow: accept the offer on the Author
      // Dashboard and pick the target journal (OL -> JO). Only journals whose
      // Scholar1 step leaves that choice to the author are in scope — see
      // TRANSFER_ACCEPT_TARGETS. Not a CI dependency yet.
      name: 'workflow-transfer-accept',
      testDir: 'tests/system/setup',
      testMatch: 'workflow.transfer-accept.ts',
      use: account3Use,
      dependencies: ciDeps(['workflow-transfer']),
    },
    {
      name: 'workflow-reject-dashboard',
      testDir: 'tests/system/specs/workflows',
      // Reject runs for all journals (see workflow.reject.ts), so verify them all.
      testMatch: '**/*-workflows.spec.ts',
      grep: /should appear.*after reject/,
      use: account3Use,
      workers: 3,
      dependencies: process.env.CI ? [] : ['workflow-reject-resubmit'],
    },
    {
      // Author-side verify for the revision flow — mirrors workflow-reject-dashboard.
      // Live, not a no-op: the "after revision" tests in the *-workflows specs
      // have no `.skip` on them (and the comment here claiming otherwise was
      // wrong). Run it in the same invocation as workflow-revision — see the
      // census note on that project.
      name: 'workflow-revision-dashboard',
      testDir: 'tests/system/specs/workflows',
      testMatch: '**/*-workflows.spec.ts',
      grep: /should appear.*after revision/,
      use: account3Use,
      workers: 3,
      dependencies: process.env.CI ? [] : ['workflow-revision'],
    },
    {
      // Ingestion verify for resubmitted manuscripts — mirrors the ingestion
      // project but keyed on the "- Resubmission test" title marker. Read-only.
      // Tests are skipped for now (revision pipeline is dormant); run the
      // workflow-resubmissions setup first, then remove the `.skip`s.
      name: 'workflow-resubmission-ingestion',
      testDir: 'tests/system/specs/resubmission-ingestion',
      use: account3Use,
      workers: 3,
      dependencies: process.env.CI ? [] : ['setup-auth-workflow'],
    },
    {
      // Ingestion verify for TRANSFERRED manuscripts — mirrors the two below,
      // keyed on the "- Transfer test" title marker. Read-only. Run the
      // workflow-transfer-accept setup first: that step is what submits the
      // draft an accepted transfer leaves behind.
      name: 'workflow-transfer-ingestion',
      testDir: 'tests/system/specs/transfer-ingestion',
      use: account3Use,
      workers: 3,
      dependencies: process.env.CI ? [] : ['setup-auth-workflow'],
    },
    {
      // Ingestion verify for revised manuscripts — mirrors
      // workflow-resubmission-ingestion but keyed on the "- Revision test" title
      // marker. Read-only. Run the workflow-revision-submissions setup first.
      name: 'workflow-revision-ingestion',
      testDir: 'tests/system/specs/revision-ingestion',
      use: account3Use,
      workers: 3,
      dependencies: process.env.CI ? [] : ['setup-auth-workflow'],
    },

    // ── Wave 4: Full submissions & ingestion ─────────────────────────────────
    {
      name: 'full-submissions',
      grep: /@ingestion_article|@ingestion_communication/,
      testDir: 'tests/system/specs/authenticated',
      testMatch: '**/acs-*-full-submission.spec.ts',
      use: account2Use,
      workers: 3,
      dependencies: ciDeps(['setup-auth', 'setup-data']),
    },
    {
      name: 'ingestion',
      testDir: 'tests/system/specs/ingestion-tests',
      use: account2Use,
      workers: process.env.CI ? 3 : 4,
      dependencies: ciDeps(['setup-auth', 'full-submissions']),
    },
    {
      // Affiliation → generated-XML round trip. Submits as the author account,
      // then reads the publication back through the ADMIN Submission Tools page
      // in its own context (the admin isn't an author, so it can't ride the
      // auth-state artifact — it signs in itself from `admin_account`).
      // Single-worker: one full submission plus an admin login is already the
      // whole project, and a second worker only adds another admin sign-in.
      name: 'affiliation-xml',
      testDir: 'tests/system/specs/submission-tools',
      // Account 3, not account 1 — the same reason `submissions-setup` uses it.
      // Account 1 is not covered by self-heal and goes bad periodically (see the
      // 2026-08-19 and 2026-10-21 entries in CLAUDE.md); on 2026-10-21 every
      // write it attempted raised the draft-save danger toast and its file
      // uploads failed outright, while account 3 ran the identical spec green in
      // 49s. Move it back once account 1 is healthy if keeping this suite off
      // the workflow accounts matters more.
      use: account3Use,
      workers: 1,
      dependencies: ciDeps(['setup-auth']),
    },

    // ── Regression ───────────────────────────────────────────────────────────
    {
      name: 'regression',
      testDir: 'tests/regression/specs',
      use: account1Use,
      workers: 3,
      dependencies: ciDeps(['setup-auth']),
    },

    // ── Manual (NOT in CI) ───────────────────────────────────────────────────
    // Ad-hoc PROD checks. No workflow invokes this project and it has no
    // dependencies, so it never runs in CI — only via `npm run test:zip-prod`.
    // The spec self-authenticates against prod, so it uses a fresh context (no
    // stored auth state) and no setup-auth dependency.
    {
      name: 'zip-prod-check',
      testDir: 'tests/manual',
      testMatch: '**/*.prod.spec.ts',
      use: {
        ...devices['Desktop Chrome'],
        extraHTTPHeaders: OSANO_HEADERS,
        launchOptions: { args: BROWSER_ARGS },
        storageState: undefined,
      },
      workers: 1,
    },

    // {
    //   name: 'ingestion-verify',
    //   testDir: 'tests/system/specs/ingestion-tests',
    //   use: account2Use,
    //   workers: process.env.CI ? 3 : 4,
    //   dependencies: ciDeps(['setup-auth']),
    // },
  ],
});

export default config;
