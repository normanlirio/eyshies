# GitHub Actions CI/CD Guide
**Automation-Frontend — Playwright Test Framework**

---

## What is CI/CD?

**CI** stands for **Continuous Integration** — every time code is pushed or a pull request is opened, a pipeline runs automatically to validate the code (in this case, run your tests).

**CD** stands for **Continuous Delivery/Deployment** — automatically delivering a build or result after tests pass.

For this project, we use GitHub Actions purely for **CI**: automatically running Playwright tests on a schedule or on code changes, and reporting the results.

```
Developer pushes code
        │
        ▼
GitHub Actions starts the pipeline
        │
        ├── TRACK A (TEST env)              TRACK B (DEV env)
        │   JOB 1A: auth-test          JOB 1B: auth-dev
        │   Login → save cookies  (parallel)  Login → save cookies
        │         │                                  │
        │         ▼ needs: auth-test                 ▼ needs: auth-dev
        │   JOB 2A: test-agreement       JOB 2B: test-articles
        │   AgreementManager.spec.ts     allArticle.spec.ts
        │   (TEST environment)           (DEV environment)
        │         │                                  │
        └─────────┴──────────────────────────────────┘
                  │
                  ├── ✅ All pass → Green checkmark on your commit/PR
                  └── ❌ Any fail → Red mark + email notification + failure artifacts
```

---

## What triggers the pipeline?

Defined in the `on:` section at the top of the YAML file.

| Trigger | When it runs |
|---|---|
| `push` | Every time you push commits to `main`, `master`, or `develop` |
| `pull_request` | Every time a PR is opened or updated targeting those branches |
| `schedule` | Every day at **6:00 AM Philippine Time** (automatically, no action needed) |
| `workflow_dispatch` | Manually, from the Actions tab on GitHub — triggers all four jobs |

---

## The YAML file explained line by line

File location: `.github/workflows/playwright.yml`

### Section 1 — Triggers

```yaml
on:
  push:
    branches: [main, master, develop]     # runs on every push to these branches
  pull_request:
    branches: [main, master, develop]     # runs when a PR targets these branches
  schedule:
    - cron: '0 22 * * *'                  # 10 PM UTC daily = 6 AM PHT
  workflow_dispatch:                       # manual trigger from the Actions tab
    inputs:
      environment: ...                     # dropdown: test or dev
      test_file: ...                       # optional: run a single spec file
      skip_groups: ...                     # optional: skip certain describe blocks
      run_only_groups: ...                 # optional: run only certain describe blocks
```

> **Cron format:** `minute hour day month weekday` — all in UTC.
> `0 22 * * *` = at minute 0, hour 22 (10 PM UTC), every day, every month, every weekday.
> 10 PM UTC = 6 AM PHT (UTC+8).

---

### Section 2 — The four jobs

The pipeline runs two independent tracks in parallel. Each track has its own auth job and test job.

**Track A — Agreement Manager (TEST environment)**

| Job | Key line | What it does |
|---|---|---|
| `auth-test` | — | Logs into TEST env, saves cookies to `auth-state-test` artifact |
| `test-agreement` | `needs: auth-test` | Downloads test cookies, runs `AgreementManager.spec.ts` against TEST env |

**Track B — All Articles (DEV environment)**

| Job | Key line | What it does |
|---|---|---|
| `auth-dev` | — | Logs into DEV env, saves cookies to `auth-state-dev` artifact |
| `test-articles` | `needs: auth-dev` | Downloads dev cookies, runs `allArticle.spec.ts` against DEV env |

**Steps common to every job:**

| Step | What it does |
|---|---|
| `Checkout repository` | Downloads your code (each job runs on a fresh machine) |
| `Set up Node.js` | Installs Node 20 |
| `Install dependencies` | `npm ci` — exact locked versions from `package-lock.json` |
| `Install Playwright browsers` | Installs Chromium + Linux system dependencies |
| `Create .env from secrets` | Writes `.env` from GitHub Secrets — credentials never stored in the repo |

**Steps in auth jobs only:**

| Step | What it does |
|---|---|
| `Run save-auth test` | Runs `save-auth.spec.ts` — logs in and saves session to `.auth/state.json` |
| `Upload auth state` | Passes `.auth/state.json` to the paired test job via artifact |

**Steps in test jobs only:**

| Step | What it does |
|---|---|
| `Download auth state` | Restores `.auth/state.json` so `navigateWithAuth()` works |
| `Run * Tests` | Runs the spec file for this track only |
| `Generate Allure report` | Runs `npx allure generate` to build the HTML report |
| `Upload Allure report` | Saves the generated Allure report as an artifact (30 days) |
| `Upload Playwright HTML report` | Saves the Playwright HTML report as an artifact (30 days) |
| `Upload test failure artifacts` | Only on failure — screenshots, videos, traces (7 days) |

---

### Section 4 — Why each job reinstalls everything

Each GitHub Actions job runs on a **completely fresh, isolated virtual machine**. There is no shared disk between jobs. This is by design — it makes runs reproducible and secure.

The only way to share data between jobs is through **artifacts** (files uploaded/downloaded between jobs), which is exactly how we pass `.auth/state.json` from Job 1 to Job 2.

---

## How to add a new test suite

Each test suite gets its own dedicated pair of jobs — one auth job and one test job. This keeps environments isolated and reports separate.

Say you want to add `tests/JournalManager.spec.ts` running against the **TEST** environment.

### Step 1 — Confirm the `test.describe()` name

```typescript
// tests/JournalManager.spec.ts
test.describe('Journal Manager Page', () => {   // ← this is what you need
```

### Step 2 — Add two new jobs to the workflow

Open `.github/workflows/playwright.yml` and copy the existing Track A block (`auth-test` + `test-agreement`). Paste it below and change:

- Job names: `auth-journal` and `test-journal`
- `ENVIRONMENT=test` (or `dev` — whichever env the suite targets)
- Artifact names: `auth-state-journal`
- The `Run` step: point to your spec file and describe name
- `needs:` on the test job: `auth-journal`

```yaml
  auth-journal:
    name: "[TEST] Save Auth State (Journal Manager)"
    ...same steps as auth-test...
    - name: Upload auth state (journal)
      with:
        name: auth-state-journal    ← unique artifact name

  test-journal:
    name: "[TEST] Journal Manager Tests"
    needs: auth-journal             ← paired to its own auth job
    ...
    - name: Download auth state (journal)
      with:
        name: auth-state-journal    ← matches upload above

    - name: Run Journal Manager Tests
      run: npx playwright test tests/JournalManager.spec.ts --project=chromium --grep "Journal Manager Page"
      env:
        ENVIRONMENT: test

    - name: Upload Allure report
      with:
        name: allure-report-journal-${{ github.run_number }}   ← unique name

    - name: Upload Playwright HTML report
      with:
        name: playwright-report-journal-${{ github.run_number }}
```

### Step 3 — Push and verify

```bash
git add .github/workflows/playwright.yml
git commit -m "ci: add Journal Manager tests to pipeline"
git push
```

---

## Quick reference — common edits

### Change the schedule time

Find this line in the YAML:
```yaml
- cron: '0 22 * * *'
```

Use this table to convert PHT to UTC (subtract 8 hours):

| You want (PHT) | Change cron to (UTC) |
|---|---|
| 6:00 AM | `0 22 * * *` (previous day UTC) |
| 8:00 AM | `0 0 * * *` |
| 12:00 PM (noon) | `0 4 * * *` |
| 6:00 PM | `0 10 * * *` |

Format is always: `minute hour * * *`

### Run on weekdays only (skip Saturday/Sunday)

```yaml
- cron: '0 22 * * 1-5'    # 1=Monday, 5=Friday
```

### Change which branches trigger the pipeline

```yaml
push:
  branches: [main]         # only run on main, not develop
```

### Add a new environment variable / secret

1. Add the secret in GitHub → Settings → Secrets and variables → Actions → New repository secret
2. In the YAML, add it to **both** the `auth` job and the `test` job's "Create .env from secrets" step:

```yaml
MY_NEW_VAR=${{ secrets.MY_NEW_VAR }}
```

---

## Viewing results after a run

1. Go to your repo on GitHub
2. Click the **Actions** tab
3. Click any workflow run to open it
4. You'll see the two jobs: **Save Authentication State** and **Run Tests**
5. Click either job to see step-by-step logs
6. Scroll to the bottom of the run page to find downloadable **Artifacts**:
   - `playwright-report-{number}` — download and open `index.html` in your browser
   - `allure-results-{number}` — run `npm run allure:report` locally after placing these in `allure-results/`
   - `test-failures-{number}` — only appears on failure; contains screenshots and videos

---

## Summary of files

```
.github/
├── workflows/
│   └── playwright.yml       ← the pipeline definition (edit this to change what runs)
├── CI-CD-GUIDE.md           ← this guide
└── GITHUB_ACTIONS_SETUP.md  ← one-time setup instructions (secrets, first push)
```
