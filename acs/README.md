# ACS Test Automation

End-to-end Playwright + TypeScript suite for the **ACS Manuscript submission system**
(ChronosHub `publishprep.acs.org` front end + **Scholar1 / ScholarOne** editorial back end),
across 8 ACS journals.

This file is the **handover document**: what the framework is, how to run it, how to keep it
alive, and where the knowledge lives. It is written for someone who has not worked on it before.

> **Read `CLAUDE.md` before debugging anything.** It is the project's incident log —
> every root cause this suite has ever paid for, dated, with the evidence and the fix. Most
> "new" failures are already in there. This README tells you how the system works;
> `CLAUDE.md` tells you how it fails.

---

## Contents

1. [What this tests](#what-this-tests)
2. [Setup](#setup)
3. [Layout](#layout)
4. [Running tests](#running-tests)
5. [Projects and how they chain](#projects-and-how-they-chain)
6. [CI](#ci)
7. [Accounts](#accounts)
8. [Maintenance sweeps](#maintenance-sweeps)
9. [Test cases and traceability](#test-cases-and-traceability)
10. [Agentic QE](#agentic-qe)
11. [Troubleshooting: first 10 minutes](#troubleshooting-first-10-minutes)
12. [Handover notes](#handover-notes)

---

## What this tests

Two systems, joined by an SSO handshake:

| System | Host | What runs against it |
|---|---|---|
| **ChronosHub app** (author-facing) | `publishprep.acs.org` | submissions, validations, sections, dashboard, regression |
| **Scholar1 / ScholarOne** (editor-facing) | `acsparagonplusimpl.acs.org` | the workflow chain — unsubmit, reject, revision, transfer |
| **ACS Auth0 IdP** | `loginimpl.acs.org` | login / logout |
| **ACS SSO signup** | `accountimpl.acs.org` | registration (minting new pool accounts) |

### The eight journals

Source of truth: `tests/system/fixtures/config/journal-titles.ts`.

| Code | Journal | Research type |
|---|---|---|
| `am` | ACS Applied Materials & Interfaces | Article |
| `ea` | ACS ES&T Air | Article |
| `es` | Environmental Science & Technology | Article |
| `ja` | Journal of the American Chemical Society | Article |
| `jf` | Journal of Agricultural and Food Chemistry | Article |
| `jo` | The Journal of Organic Chemistry | Article |
| `ol` | Organic Letters | **Communication** |
| `se` | ACS Sensors | Article |

A ninth, **ACS Omega (`ao`)**, exists only as a *transfer target* — `jo`/`jf` transfer into it,
so its form must be fillable. It is not a workflow journal; see `ao-config.ts` and the
`destinationOnly` flag in `workflow-submission-config.ts`.

**Manuscript-type names are journal-specific.** Organic Letters' research type is
*Communication*, not *Article*. Always check the journal's `<code>-config.ts` before assuming.

### Test categories

| Category | What it proves |
|---|---|
| **Full submission** | every field filled, submit succeeds, receipt renders |
| **Minimal submission** | required fields only; exercises the AI extractor |
| **Validation** | the form renders the field types the journal's API declares |
| **Sections** | one form section in isolation (file upload, authors, funding, …) |
| **Regression** | per-field behaviour, fully traced to the test-case CSV |
| **Workflows** | the editorial lifecycle in Scholar1 → verified back on the author dashboard |
| **Ingestion** | a submitted manuscript appears correctly in the editorial system |
| **Contracts** | watched API endpoints still return the status + shape they did yesterday |

---

## Setup

```bash
cd acs
npm install
npx playwright install --with-deps
```

Then create `acs/.env`. It is **not** tracked — get the values from the team or from the
GitHub secrets listed below.

```env
ENV=staging                 # staging | prod
BASE_URL=https://publishprep.acs.org/

ACS=<account 1 ACS ID>      # primary submission account
PW=<shared password>        # ALL automation accounts share this one password
REVIEWER_ACS=<reviewer ACS ID>

WORKFLOW_USER=<Scholar1 editor user>
WORKFLOW_PW=<Scholar1 editor password>

ADMIN_ACS=BigTuna           # optional; admin Submission Tools. Password is PW.
EXPLORE_ACS=<explorer ACS ID>   # optional; the agentic-QE explorer account

FEATURE_FLAGS=true
```

### The CI secrets these map to

| `.env` | GitHub secret |
|---|---|
| `ACS` | `ACS_ID` |
| `PW` | `ACS_PW` |
| `REVIEWER_ACS` | `ACS_REVIEWER_ID` |
| `WORKFLOW_USER` | `ACS_WORKFLOW_USER` |
| `WORKFLOW_PW` | `ACS_WORKFLOW_PW` |
| — | `ACS_SLACK_WEBHOOK_URL` (the nightly report) |

`ACS_WORKFLOW_USER` / `ACS_WORKFLOW_PW` are the **ScholarOne editor** credentials. When those
stop working the entire workflow chain dies in seconds with *"The User ID and/or Password you
entered were not found."* — that is account-side and nobody can fix it from this repo.

---

## Layout

```
acs/
├── CLAUDE.md                        ← the incident log. Read it.
├── README.md                        ← this file
├── TEST_BACKLOG.md                  ← cases still to automate
├── ACS_Test_Cases_Documentation.csv ← GENERATED. Never hand-edit.
├── playwright.config.ts             ← ~37 projects and their dependency waves
├── eslint.config.js  eslint-rules/  ← includes the custom `local/require-trace` rule
├── scripts/
│   └── check-traceability.js        ← the CSV generator AND the PR gate (one code path)
├── tools/                           ← standalone helpers, not part of the suite
│   ├── chronoshub-qa-filler/        browser extension: fills a submission form by hand
│   ├── backlog-rag/  journals-rag/  query TEST_BACKLOG.md / journal requirements
│   └── manuscript-samples/          scope-scoring fixtures (gitignored)
└── tests/
    ├── manual/                      run by hand only (prod checks)
    ├── regression/                  the fully-traced per-field suite (TC_056+)
    └── system/
        ├── builders/   constants/   utils/
        ├── fixtures/
        │   ├── auth/                storage states + the ACS ID POOL FILES
        │   ├── config/              accounts, authors, orgs, API contracts
        │   ├── journal-config/      one <code>-config.ts per journal
        │   ├── data/                generated API caches, msc-ids.json
        │   ├── files/               manuscript.docx, coverletter.docx, …
        │   └── types/               enums, interfaces, the `test` fixture
        ├── helpers/                 AuthHelper, AccountSelfHeal, workflow.*
        ├── pages/                   page objects
        │   ├── auth/ home/ admin/ scholar1/ submission/
        ├── setup/                   auth.setup.ts, testdata.setup.ts, workflow.*.ts
        └── specs/                   the tests
```

### Path aliases

```
@/*          → tests/*
@system/*    → tests/system/*
@pages/*     → tests/system/pages/*
@fixtures/*  → tests/system/fixtures/*
@utils/*     → tests/system/utils/*
```

---

## Running tests

**There are deliberately very few npm scripts** — 18, and only four of them run tests.
Everything else is a plain `npx playwright test` invocation. The suite used to carry 135
scripts, most of them the same two flags multiplied by eight journals; the per-journal and
per-project variants were removed rather than maintained.

> **Always prefix with `npx dotenv -e .env --`.** `playwright.config.ts` does *not* load
> `.env` itself, so a bare `npx playwright test` runs with no `ACS` / `PW` / `WORKFLOW_USER`
> and every login fails. `--list` works without it, which makes this easy to miss.

### The scripts that exist

```bash
# Gates — run these before any PR
npm run typecheck            # tsc --noEmit
npm run lint                 # eslint
npm run check:traceability   # CSV matches the tests
npm run test-cases:generate  # regenerate the CSV after adding/renaming a test

# Registration — mints a NEW pool ACS ID and records it
npm run test:registration
npm run test:registration-stress   # currently inert; its spec is test.fixme()'d

# Account sweep — resets every pool account's profile name after a DB refresh
npm run test:profile-names

# Full submissions
npm run test:full-submissions

# Workflow chain
npm run test:workflow-setup        # scan "Under Consideration", seed msc-ids.json
npm run test:workflow-submissions  # SEED fresh manuscripts (by hand, after a rotation)
npm run test:workflows             # the chain
npm run test:workflows:fresh       # ... from a clean auth + data + submission setup
npm run test:workflows:unsubmit    # --grep unsubmit
npm run test:workflows:reject      # --grep reject

# Reports
npm run allure:generate && npm run allure:open
npm run debug
```

### Everything else: `--project`

One project per suite. The full list is in `playwright.config.ts`; these are the ones you
will actually reach for:

```bash
E="npx dotenv -e .env -- playwright test"

$E --project=setup-auth            # mint storage states (do this first)
$E --project=setup-data            # refresh the journal/editor API caches

$E --project=submissions           # account 1 submissions
$E --project=submissions-setup     # the SAME specs as account 3 — the discriminator
$E --project=validations           # form-shape checks, all journals
$E --project=sections              # one form section at a time
$E --project=regression            # the traced per-field suite
$E --project=dashboard --project=mocking --project=contracts
$E --project=login --project=logout
$E --project=manuscript-checker --project=affiliation-xml --project=profile
```

Workflow steps, when you need one on its own rather than the whole chain:

```bash
$E --project=workflow-unsubmit            # also: -reject-resubmit, -revision,
$E --project=workflow-transfer            #       -transfer-accept, -resubmissions,
$E --project=workflow-revision-submissions#       -revision-submissions, the *-dashboard
$E --project=workflow-resubmission-ingestion  #   and *-ingestion verifies
```

### Narrowing a run

```bash
# one journal
$E --project=workflows tests/system/specs/workflows/ol-workflows.spec.ts

# one journal, one step
$E --project=workflows tests/system/specs/workflows/ol-workflows.spec.ts --grep reject

# one section spec
$E --project=sections tests/system/specs/authenticated/sections/additions-and-corrections/fileupload.spec.ts

# one journal's validations
$E --project=validations tests/system/specs/authenticated/batch0/es

# one traced case
$E --project=regression --grep '@TC_061'
```

Two things that bite:

- **`--grep` does NOT filter dependency projects.** Every project pulled in as a dependency
  runs its full test set. Add `--no-deps` when that matters.
- **Transfer filters by env var, not by path** — `TRANSFER_JOURNALS=am` — because one
  Scholar1 editor session drives every journal inside a single test.

### Iterating locally without re-running setup

`globalTeardown` resets the auth files to `{}` after every run. **`CI=1` skips that teardown
and empties the local dependency wiring**, so:

```bash
CI=1 $E --project=setup-auth --no-deps      # mint once
CI=1 $E --project=validations --no-deps     # iterate
```

> **A storage state expires in about an hour.** A long session outlives its own auth, and an
> expired one makes the dashboard render **empty** rather than erroring — which looks exactly
> like a broken locator, or like an account with no data. Re-mint before diagnosing any mass
> failure.

### Reports

```bash
npx playwright show-report
npm run allure:generate && npm run allure:open
```

## Projects and how they chain

`playwright.config.ts` defines ~37 projects. The important thing to understand is that
**dependencies only apply locally**: `ciDeps()` returns `[]` when `CI` is set, because in CI the
ordering is wired through separate GitHub Actions jobs instead.

```
setup-auth ─┬─ setup-data ─┬─ submissions / submissions-setup
            │              ├─ validations / sections / dashboard
            │              └─ mocking
            ├─ contracts
            ├─ regression
            ├─ affiliation-xml / manuscript-checker / profile
            └─ (login, logout, profile-names need NO setup — they sign in themselves)

setup-auth-workflow ── workflow-setup ─┬─ workflow-unsubmit ── workflow-unsubmit-dashboard
                                       ├─ workflow-reject-resubmit ── workflow-reject-dashboard
                                       ├─ workflow-revision ── workflow-revision-dashboard
                                       │                    └─ workflow-revision-submissions ── workflow-revision-ingestion
                                       ├─ workflow-resubmissions ── workflow-resubmission-ingestion
                                       └─ workflow-transfer ── workflow-transfer-accept ── workflow-transfer-ingestion

full-submissions ── ingestion
```

Three projects have no npm script because CI invokes them directly or they run as a
dependency: `setup-auth-workflow`, `workflow-unsubmit-dashboard`, `ingestion`.

### Why the workflow chain is shaped the way it is

Every step **consumes** what it acts on. `workflow-setup` scans the author dashboard's
"Under Consideration" lane and records one manuscript per journal per *slot*
(`mscId` → unsubmit, `rejectMscId` → reject, `revisionMscId` → revision) into
`msc-ids.json`. Those slots are **not interchangeable** — a `?? mscId` fallback in a slot
resolver hands back a manuscript an earlier step already spent, and that has caused four
separate production incidents. If a slot is empty, the journal must **skip**, not fall back.

A step that can legitimately have nothing to do calls `test.skip()` *inside* the test, which
Playwright reports as **passed**. So:

> **Read the census line, never the pass/fail.**
> `[workflow-setup] manuscript census — account3: 8/8 | account2: 8/8` is the result.
> `1 passed` on a job whose entire purpose is to mutate Scholar1 is compatible with it having
> touched nothing at all. Runtime is the cheapest tell — a real run takes minutes, a no-op
> takes seconds.

---

## CI

Seven workflows, at the **repo root** in `../.github/workflows/`. All times UTC, Mon-Fri.

| Workflow | File | Trigger | What it runs |
|---|---|---|---|
| **ACS Auth Tests** | `acs-auth.yml` | `0 3 * * 1-5` | `logout`, then `login`. Single-worker. **Must finish before 4 AM** — it does an SSO single logout on the shared account. |
| **ACS Tests** | `acs.yml` | `0 4 * * 1-5` | setup-auth → api-contracts, setup-data → submissions (8 journals + sections), submissions-setup, validations, mocking → combine-reports |
| **ACS Full Submissions** | `acs-full-submissions.yml` | `0 5 * * 1-5` | full submissions, produces the manuscripts ingestion verifies |
| **ACS Regression** | `acs-regression.yml` | `0 5 * * 1-5` | the traced regression suite |
| **ACS Workflow Tests** | `acs-workflows.yml` | `workflow_run` after *ACS Tests* | the whole editorial chain (~85 min, incl. two deliberate settle sleeps) |
| **ACS Ingestion Tests** | `acs-ingestion.yml` | `workflow_run` after *Full Submissions* | ingestion verify **+ the Slack report** |
| **ACS Traceability Check** | `acs-traceability.yml` | every PR touching `acs/**` | `check:traceability`. No browsers, no secrets, ~30s. |

### Triggering manually

Actions → pick the workflow → *Run workflow*. Order:

1. **ACS Tests** + **ACS Full Submissions** together (independent)
2. **ACS Workflows** alongside or just after
3. **ACS Ingestion** last — its Slack job waits for the others

**ACS Auth** and **ACS Regression** can be run at any point on their own.

### The Slack report — and the two ways it silently disappears

`notify-slack` in `acs-ingestion.yml` is the **only** Slack-posting job in the pipeline, and
it is all-or-nothing: it waits for every workflow named in `SUITE_WORKFLOWS` to complete, and
**skips the post entirely** if any of them doesn't, while still exiting *green*. From the
outside that looks identical to "CI did not run". Two causes, both seen:

- **A workflow is disabled in GitHub.** It never creates a run, the wait times out, no report.
  Keep `SUITE_WORKFLOWS` in step with what is actually *enabled*, and grep the other workflow
  files for a filename before disabling it.
- **The chain over-ran the wait budget** (`COMPLETE_LIMIT`, currently 150 min). `ACS Workflow
  Tests` can't start until `ACS Tests` finishes, and then needs ~85 minutes of its own — so
  any slowdown in `ACS Tests` eats the report.

If someone says "CI didn't run", open the `notify-slack` log before believing them.

### Reading a red run

**The workflow's own red/green is the merge job's**, not the tests'. A single flaky artifact
download in `combine-reports` reds a run in which every test passed. Always query per-job:

```bash
gh run view <id> --json jobs \
  -q '.jobs[] | select(.conclusion!="success" and .conclusion!="skipped") | .name'
```

And when a job has been **`skipped`** for days behind an upstream failure, its last `success`
is the last time anything was actually verified:

```bash
for r in $(gh run list --workflow=acs-workflows.yml --limit 12 --json databaseId -q '.[].databaseId'); do
  gh run view $r --json jobs -q '.jobs[]|select(.name=="workflow-revision-submissions")|.conclusion'
done
```

---

## Accounts

This is the single biggest source of false alarms in the suite. **Before reading any mass
failure as a regression, work out which account is in play.**

### The accounts

| Slot | Where the ID comes from | Used by | Self-heal? |
|---|---|---|---|
| **Account 1** | `process.env.ACS` (`.env` / `ACS_ID`) | submissions, validations, sections, mocking, dashboard, regression | **No** |
| **Account 2** | `ingestion_account` in `test-config.ts` + `auth-account2-acsid.json` | full-submissions, ingestion, workflow fallback | Yes |
| **Account 3** | `workflow_account` in `test-config.ts` + `auth-account3-acsid.json` | submissions-setup, the whole workflow chain | Yes |
| **Reviewer** | `process.env.REVIEWER_ACS` | login / logout only | No |
| **Admin** | `admin_account` (`ADMIN_ACS`, default `BigTuna`) | admin Submission Tools (`affiliation-xml`) | No |
| **Explorer** | `process.env.EXPLORE_ACS` | the `explore-product` agent | No |

All of them share **one password**, `process.env.PW`. Rotating an account therefore only ever
means swapping the **ACS ID**.

### The free discriminator

Account 1 and account 3 run **the same submission specs** under different projects. When
account-1 jobs fail and the account-3 `Setup Submission` jobs pass *in the same run*, the
account is at fault, not the suite:

```bash
npx dotenv -e .env -- playwright test --project=submissions        # account 1
npx dotenv -e .env -- playwright test --project=submissions-setup  # account 3 — identical specs
```

### Why accounts break

- **~200-submission ceiling.** Submissions cannot be deleted, so an account eventually fills up.
- **Lost history.** It logs in, paints a dashboard, and every submitted lane reads 0.
- **Dead on the app side.** The IdP authenticates the ID but there is no app profile — login
  bounces back to `/app/login?code=…` with *no error banner*.
- **Multi-role.** The account grew a Reviewer role, so sign-in stops at `/app/role-selection`.
  That is **not** a dead account — it just needs the role answering.
- **No affiliation.** Any account minted since the Auth0 cutover (Oct 2026) has an empty
  affiliation and **cannot submit** — the submit POST answers *"Submitting user is missing an
  affiliation."* It still logs in and renders a dashboard, so every health check passes it.

### Self-heal (accounts 2 and 3 only)

`auth.setup.ts` calls `selfHealAccount()` (`helpers/AccountSelfHeal.ts`). It verifies the ID
logs in, the dashboard renders, and — via `historyIntact()` — that an account **on record as
owning submitted manuscripts** has not lost them. If not, it takes the next unused ID from the
pool file, retires the old one, and writes the winner to `active-accounts.json`.

Two things to know:

- **A rotation reported in CI is ephemeral.** Self-heal writes into the *runner's* checkout,
  which is discarded. Check `git show origin/main:acs/tests/system/fixtures/auth/auth-account3-acsid.json`
  before believing a Slack "⚠️ Account rotated" line.
- **Never run `setup-auth` locally during an IdP outage.** It rewrites the **git-tracked** pool
  files, and a run where nothing can log in is exactly the shape that retires good IDs. After
  any local `setup-auth`, `git status tests/system/fixtures/auth/` before you walk away.

### Swapping an account by hand — all four steps, or it doesn't take

The pool files are ordered lists:

```jsonc
{ "accounts": [
  { "acsId": "wf_261121_705297", "email": "…", "used": "current" },  // in use
  { "acsId": "wf_261203_500653", "email": "…", "used": false     },  // next
  { "acsId": "wf_260909_563409", "email": "…", "used": true, "note": "lost history 2026-11-17" }
]}
```

`"current"` = in use · `false` = free · `true` = retired, **never reuse**.

1. **`test-config.ts`** — set the new ID as the `activeAcsId('account3', …)` fallback.
2. **The pool file** — new entry → `"used": "current"`, old entry → `"used": false` (or
   `true` + a `note` if it is genuinely broken). **This one wins over `test-config.ts`**, so it
   is what actually switches CI.
3. **`tests/system/fixtures/auth/active-accounts.json`** — delete it. It is gitignored and
   local-only, and it silently overrides the config on your machine while CI uses the marker.
4. **Reset `msc-ids.json`'s entries for that slot to `{}`.** They are stamped with the *previous*
   occupant's ACS ID; leaving them hands the replacement another account's manuscripts to prove
   it owns, and self-heal condemns it on its first run. `workflow-setup` reseeds from a live scan.

Then **seed it**, and **verify the seed landed**:

```bash
npx dotenv -e .env -- playwright test --project=setup-auth   # confirm the log says "using <new id>"
npm run test:workflow-submissions    # submits AS account 3 — this is the seeding step
```

> A green `workflow-submissions` is **not** proof. One retired account accepted seven
> submissions that never appeared on its dashboard. Read a title back out of
> `tests/system/fixtures/data/workflow-pending/<journal>-<slot>.json` and search the dashboard
> for it.

Finally, commit `test-config.ts`, the pool file and `msc-ids.json` together.

### "Account X has no submissions" — check in this order

1. **Which ID did `setup-auth` actually log?** Its line reads
   `[self-heal] Account 3: using "<id>" — the 'current' account in …, not the configured "<other>"`.
2. **Is that the ID marked `"current"`?** The marker wins over `test-config.ts`.
3. **Has anything ever submitted as it?** A never-seeded account and a wiped one look identical.

---

## Maintenance sweeps

### Profile names — `npm run test:profile-names`

When ACS refreshes the staging database, the automation accounts come back named after real
people (`Hang Zhou`, `Yiran Wang`, …). Specs that read the profile name — the submission
factory's *Submitting Agent* assertion, the ingestion verifies, the Add-Me-as-Author
regression — then fail on every account at once.

The sweep walks every pool account self-heal could put into play (the `"current"` one plus the
free ones, in `candidateOrder()` order), and resets the profile name to **Automation QA**.
Retired IDs are skipped. Account 1 has no pool and is not swept.

- **Local and on demand only.** It is one login per account against the shared IdP — the
  suite's serial bottleneck — so it is deliberately not in CI. ~25 min for 13 accounts.
- **It verifies across a fresh sign-in**, not a reload. An earlier version re-read the name in
  the same session and reported success for an edit the backend never kept.
- **A login failure here is real signal.** That ID is a rotation candidate self-heal would pick
  and fail on — retire it in the pool file.

> **Currently failing on the platform side.** As of 2026-12-08 the rename is accepted by the UI
> and does not survive a fresh sign-in, on *every* account. The accounts were registered as
> "Automation QA", so ACS's own SSO record and the app profile disagree. This needs ACS to
> repoint those profiles; the sweep correctly reports it rather than hiding it.

### Minting new pool accounts — `npm run test:registration`

Registers against ACS's SSO signup (`accountimpl.acs.org/ssoamweb/account/doSignUp`), signs in,
and records the new ID into the pool file. The browser **must be signed out** — an existing SSO
session makes the signup land on *"You're already logged in"* and create nothing.

> **Parked:** the affiliation step is commented out (three `PARKED (2026-12-03)` markers in
> `registration.spec.ts`). The app's "Add Your Primary Affiliation" prompt hangs on save and the
> backend keeps nothing, so **every ID minted since then can sign in but cannot submit**.
> Re-enable the three markers once ACS fixes that save.

### API contracts — `--project=contracts`

Records each watched endpoint's **status + response shape** (a type skeleton, never values) and
diffs it against `fixtures/data/api-contracts.baseline.json`. ~23s, read-only, runs as a job
inside *ACS Tests*.

It exists because contract drift used to be discovered days later through an unrelated red
spec. To accept a deliberate platform change:

```bash
UPDATE_CONTRACTS=1 npx dotenv -e .env -- playwright test --project=contracts   # then commit the regenerated baseline
```

**The diff in review is the record of what the platform changed.** Add an endpoint by adding an
entry to `fixtures/config/api-contracts.ts` plus a baseline update. **Never add a non-GET** —
this runs nightly.

---

## Test cases and traceability

### The CSV is generated. Never hand-edit it.

`ACS_Test_Cases_Documentation.csv` (143 rows) is produced from the tests themselves:

```bash
npm run test-cases:generate   # regenerate (scripts/check-traceability.js --write)
npm run check:traceability    # fail if the committed file differs
```

Same script, two modes — so the gate and the generator cannot disagree. The gate runs on every
PR touching `acs/**` (`acs-traceability.yml`): no browsers, no secrets, ~30 s.

### Tagging a test

Never hand-write the tag array. `trace()` is the only way to declare a test's identity:

```ts
import { trace } from '@utils/traceability';

test(
  'should reject an invalid file extension for Manuscript File',
  trace('TC_061', { suite: 'regression', kind: 'negative', priority: 'high' }),
  async ({ pageManager }) => { … },
);
```

It expands to four tags: `@TC_061`, `@regression` (the project), `@negative` (vs `@positive`),
`@priority-high`. It also accepts `story` (Jira key) and `defect` (adds `@known-defect`) — those
become *annotations*, not tags, because only tags are `--grep`-able. Set `JIRA_BASE_URL` to turn
keys into links.

Every column of the CSV but `Priority` is derived from the code. **Priority is the one piece of
metadata a generator cannot infer, which is why it lives in the test.**

### Rules

- **IDs are allocated by hand and never reused.** Next free ID = last CSV row + 1.
- **Keep IDs opaque — no workflow verbs in a tag.** `test:workflows:reject` is a plain
  `--grep reject` against *title + tags*, so `@AC-reject-3` would silently pull tests in.
- **One ID per test *instance*.** A parameterised loop carries the ID in its loop data.
- **`@known-defect` alone still reds CI.** Pair it with `test.fixme()`/`test.fail()`.
- **`test.fail()` does not absorb a TIMEOUT** — only a throw. Park timing-out tests with
  `test.fixme()`.
- **`test.fail()` written at *describe* level marks every test in the group.** The per-test form
  is the first statement of the test *body*.
- A stale `test.fail()` reports as **`Expected to fail, but passed`** the day the platform is
  fixed. Check for one before debugging that message.

### Filtering

```bash
npx playwright test --grep '@TC_061'              # one case
npx playwright test --grep '@negative'            # one slice
npx playwright test --grep-invert '@known-defect' # exclude
```

`--grep` filters the tests of the projects you name — but **every project pulled in as a
dependency runs its full test set**. Add `--no-deps` when that matters.

### Enforcement

| Layer | Catches | When |
|---|---|---|
| ESLint `local/require-trace` | a test with no `trace()`, a malformed or computed ID | editor + `npm run lint` |
| `check:traceability` | missing/duplicate IDs, an unlinked `@known-defect`, a CSV that doesn't match | every PR |

The ESLint rule is scoped in `eslint.config.js` to `tests/regression/**/*.spec.ts` plus
`sections/article/reviewer-suggestions.spec.ts`. **Widen that glob as other suites adopt the
scheme** — currently only `regression` and `sections` are tagged
(88 tests); rows for the untagged suites are preserved verbatim and are still on the honour
system.

### The backlog

`TEST_BACKLOG.md` is the source of truth for what still needs automating — 8 unchecked items at
the time of writing. Check it **before** starting a new test, pick up an unchecked item, and
tick it when done. The `implement-backlog-test` skill works through it one item at a time.

---

## Agentic QE

The suite is set up to be worked on *with* Claude Code, not just by hand. All of it is
configuration — nothing here runs in CI, and the suite is fully usable without it.

### Where it lives

`.claude/` is **gitignored**, so anything that lives only there is lost on a fresh clone. The
tracked source of truth is `../.agents/`, and it is synced into place with:

```bash
cp ../.agents/agents/*.md .claude/agents/     # subagents
npx autoskills -y                              # skills
```

> **The project skills are NOT tracked.** `run-tests`, `implement-backlog-test`,
> `test-quality-review`, `codebase-context`, `open-pr` and `chrome-remote-debug` exist only in
> the gitignored `acs/.claude/skills/`, so they do not survive a fresh clone. `.agents/skills/`
> currently holds the general reference skills only. If the team wants to keep them, copy them
> into `.agents/skills/` and commit. `playwright-cli` needs no copy — it is reinstalled by its
> own tool (`playwright-cli install --skills=claude`).

### Subagents (`../.agents/agents/`)

| Agent | What it does |
|---|---|
| **`explore-product`** | Uses the app unscripted and reports defects with evidence. The explorer. |
| **`ci-triage`** | Investigates one failed Actions run, returns a root cause. Read-only. |
| **`journal-sweep`** | Answers one question across all 8 journals, returns a table. Read-only. |
| **`implement`** | Applies one decided change and verifies it. Never commits. |

Every one pins `model: sonnet` in its frontmatter. The split is deliberate: **Opus in the main
loop** for planning, review and root-causing; **Sonnet in subagents** for reading logs, sweeping
files and applying decided changes. The win is context, not cost — a 200-line trace stays in the
agent's window instead of crowding out `CLAUDE.md`.

### Exploration rotation (`../.agents/exploration/GOALS.md`)

A list of *places to go*, not test cases — each one somewhere a scripted test would never look.
A finished goal goes back in the queue rather than being struck off, because the point is
revisiting them as the product moves.

```
explore-product: "<the goal line>"
```

Always tell it to read the relevant `CLAUDE.md` gotchas first — half of what it would otherwise
report is already documented.

**It has paid for itself.** Its first run found that the manuscript checker had been redesigned
and now offers 5 journals, none of ours — something the suite could only ever have reported as a
broken locator. **The cadence is not yet scheduled**; see the table in `GOALS.md` for the three
options and what each one costs.

### Skills (`.claude/skills/`, from `../.agents/skills/`)

| Skill | Use when |
|---|---|
| **`run-tests`** | running any suite — maps "run the OL reject test" to the right npm script |
| **`implement-backlog-test`** | automating an unchecked `TEST_BACKLOG.md` item, one at a time |
| **`test-quality-review`** | reviewing a test change before a PR (typecheck + lint + conventions) |
| **`playwright-cli`** | live browser investigation |
| **`codebase-context`** | a cached map of the codebase, instead of re-exploring it |
| **`open-pr`** | push the branch and open a PR to `main` with a written description |
| **`chrome-remote-debug`** | attach to a real Chrome rather than a throwaway browser |

The first six are hand-written for this project and live only in the gitignored
`acs/.claude/skills/`. `../.agents/skills/` separately carries general reference skills —
`playwright-best-practices`, `accessibility`, `typescript-advanced-types` and others.

### Hooks (`.claude/hooks/`)

- **`typecheck-lint.sh`** — PostToolUse. Runs `tsc` + eslint after any TS edit and hands errors
  straight back.
- **`suggest-tests.sh`** — Stop. Names the npm script that would exercise what changed. It
  *suggests* rather than runs, deliberately: these suites hit live Scholar1 and really do
  unsubmit and reject manuscripts.

### The rule that makes it compound

From `CLAUDE.md`:

> **Any debugging session that lands on a root cause must append a dated entry to "Known
> gotchas / lessons learned" before reporting the task complete.**

Symptom-first title with a date, the mechanism, the evidence *including what was ruled out*, the
fix, and the generalisable lesson. That file is why a second occurrence of any of these costs
minutes instead of a morning. **Keep writing to it.**

### Browser investigation

Use `npx @playwright/cli` over the MCP browser tools — roughly 4× cheaper in tokens (~27k vs
~114k). Load the suite's storage state rather than signing in through the CLI:

```bash
npx @playwright/cli state-load tests/system/fixtures/auth/auth-account3.json
```

A CLI-scripted login yields an OIDC ID token with no API scope, every dashboard call 403s, and
the board renders **empty** — indistinguishable from a genuinely empty account.

**Write snapshots to a scratch directory, not the repo.** `playwright-cli snapshot
--filename=x.yml` writes to the *current* directory; `.playwright/` and `.playwright-mcp/` are
gitignored for exactly this reason.

---

## Troubleshooting: first 10 minutes

| Symptom | Check first |
|---|---|
| A whole job times out in `beforeEach` | an unbounded `waitForResponse` eating the 150 s test budget |
| Mass locator failures across many specs | **the age of `auth.json`** — it expires in ~1 h and an expired state renders an empty page |
| Every account fails the same way | one shared dependency moved (IdP host, password, Scholar1 creds) — not the accounts |
| "Login did not reach a dashboard" | read the snapshot's URL. `/app/role-selection` means the credentials were **fine** |
| A click logs *"attempting click action"* and never returns | a blocking dialog or a hung request — never a bad locator |
| `strict mode violation … resolved to N elements` | the page is **fine** and the locator is too loose |
| One journal fails on every account | the journal's data, not the account — refresh `setup-data` |
| `Expected to fail, but passed` | a stale `test.fail()`; grep the enclosing `test(`/loop, not the body |
| An overlay "intercepts pointer events" | the call log **names** the element — fix the overlay, not the locator |
| A workflow run with **zero jobs** | the YAML doesn't parse. Validate it before reading anything else |
| `ACS Tests` red, every test job green | `combine-reports` failed on an artifact download |
| No Slack report | open the `notify-slack` log — the gate suppresses and still exits green |

Two habits worth more than the table:

- **Read the trace before the error text.** `error-context.md` says *what* failed; `trace.zip`
  says *why* — DOM, network and console at each step.
- **When several tests fail in one job, do not assume one cause.** Run the suite locally in
  isolation: the environmental half reproduces and the concurrency half evaporates, and that is
  what tells them apart.

---

## Handover notes

Open items a new owner should know about, each documented in full in `CLAUDE.md`:

| Item | State |
|---|---|
| **Registration affiliation step** | Parked. The app's prompt hangs on save and keeps nothing, so new pool accounts can't submit. Three `PARKED (2026-12-03)` markers to uncomment when ACS fixes it. |
| **Profile-name sweep** | Works, but the rename does not survive a fresh sign-in on *any* account. Needs ACS to repoint the app-side profiles. |
| **Reviewer logout tests** | Conditionally skipped. The staging ScholarOne hand-off lands on the **production** Auth0 tenant. The skip is keyed on live evidence, so it un-parks itself when ACS repoints the SSO. |
| **Account 1** | Not covered by self-heal. Its failures are intermittent and track the 04:00–05:30 UTC window, so an afternoon green proves nothing. |
| **Workflow chain data ownership** | The chain has no dedicated seed data — it consumes what `ACS Tests` leaves in account 3's swimlane. Run-to-run variance on identical code is this, not flakiness. Seeding `SLOT_JOURNALS.unsubmit` beyond `ol` would fix the cause. |
| **Scholar1 msc-id lag** | Measured at **>60 min** and lengthening. Several waits are sized against it; the real fix is producing the data hours before it is consumed, not a longer sleep. |
| **Traceability coverage** | Only `regression` + `sections` are tagged (88 tests). TC_001–TC_055 are hand-written legacy rows and can rot. Widen the ESLint glob as suites adopt `trace()`. |
| **Exploration cadence** | Not scheduled. Nothing is blocked on code — it's a decision about where the agent runs and which credentials it gets. |
| **`.claude/` is gitignored** | Subagents are mirrored in the tracked `../.agents/agents/`; the six **project skills are not mirrored anywhere** and will not survive a fresh clone. Decide whether to track them. |
| **`getMscTransferId()`** | Still carries the `?? mscId` fallback chain this file warns about. Zero callers today; make it strict before wiring transfer into the slot resolvers. |

### If you only read three things

1. **`CLAUDE.md` → Known gotchas.** The incident log.
2. **The census line, not the pass/fail.** A green workflow job is compatible with it having
   done nothing.
3. **Work out which account is in play before anything else.** Most "regressions" are an
   account.

---

**Playwright**: 1.63 · **Node**: LTS · **Last updated**: 2026-12-09
