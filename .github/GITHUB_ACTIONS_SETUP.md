# GitHub Actions Setup Guide

## How the pipeline works

The workflow file `.github/workflows/playwright.yml` runs your Playwright tests automatically. It triggers on:

- **Push** to `main`, `master`, or `develop`
- **Pull Request** targeting those branches
- **Manual trigger** from the GitHub Actions tab (you pick the environment and optionally a specific test file)

---

## Step 1 — Add GitHub Secrets

Your `.env` is never committed to Git. Instead, the workflow recreates it from **GitHub Secrets** at runtime.

Go to your repo on GitHub:
> **Settings → Secrets and variables → Actions → New repository secret**

Add each secret below (copy the values from your local `.env`):

### TEST environment secrets

| Secret name             | Value from your .env              |
|-------------------------|-----------------------------------|
| `TEST_BASE_URL`         | `https://demo-publisher.chronoshub.io/` |
| `TEST_APP_USERNAME`     | your test username                |
| `TEST_APP_PASSWORD`     | your test password                |
| `TEST_API_BASE_URL`     | your test API base URL            |
| `TEST_API_KEY`          | your test API key                 |
| `TEST_SFTP_ADDRESS`     | your SFTP address                 |
| `TEST_SFTP_USERNAME`    | your SFTP username                |
| `TEST_SFTP_PASSWORD`    | your SFTP password                |
| `TEST_SFTP_REMOTE_PATH` | `/Chronos`                        |

### DEV environment secrets

| Secret name            | Value from your .env                              |
|------------------------|---------------------------------------------------|
| `DEV_BASE_URL`         | `https://dev-karger.chronoshub.io/?profile=chronos` |
| `DEV_APP_USERNAME`     | your dev username                                 |
| `DEV_APP_PASSWORD`     | your dev password                                 |
| `DEV_API_BASE_URL`     | your dev API base URL                             |
| `DEV_API_KEY`          | your dev API key                                  |
| `DEV_SFTP_ADDRESS`     | (leave blank if unused)                           |
| `DEV_SFTP_USERNAME`    | (leave blank if unused)                           |
| `DEV_SFTP_PASSWORD`    | (leave blank if unused)                           |
| `DEV_SFTP_REMOTE_PATH` | (leave blank if unused)                           |

---

## Step 2 — Push the workflow file

```bash
git add .github/workflows/playwright.yml
git commit -m "ci: add GitHub Actions Playwright workflow"
git push
```

The pipeline will trigger automatically on the next push.

---

## Step 3 — Run manually (optional)

1. Go to your repo → **Actions** tab
2. Click **Playwright Tests** in the left sidebar
3. Click **Run workflow**
4. Choose `test` or `dev` environment
5. Optionally enter a specific test file (e.g. `tests/allArticle.spec.ts`)
6. Click the green **Run workflow** button

---

## Viewing results

After a run, click the workflow run in the **Actions** tab. At the bottom you'll find:

| Artifact | Contents |
|---|---|
| `playwright-report-{run#}` | HTML report — download and open `index.html` |
| `allure-results-{run#}` | Raw Allure data (generate locally with `npm run allure:report`) |
| `test-failures-{run#}` | Screenshots, videos, and traces for failed tests only |

Reports are kept for **30 days** (failures kept for **7 days**).

---

## Key design decisions

**Why recreate `.env` from secrets?**
Your `EnvironmentManager` requires a `.env` file to exist and throws if it's missing. The workflow writes a fresh `.env` from secrets at step 5, so the framework works without any code changes.

**Why `npm ci` instead of `npm install`?**
`npm ci` uses the exact versions locked in `package-lock.json`, making builds reproducible.

**Why `--with-deps` for browser install?**
Ubuntu CI runners don't have browser system dependencies pre-installed. `--with-deps` installs them alongside Chromium automatically.

**`forbidOnly` and `retries` are already CI-aware**
Your `playwright.config.ts` already sets `forbidOnly: !!process.env.CI` and `retries: process.env.CI ? 2 : 0`. The workflow sets `CI: true`, so these kick in automatically.
