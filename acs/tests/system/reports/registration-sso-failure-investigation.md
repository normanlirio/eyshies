# Registration Stress Test — "SSO Account Creation Failed" Investigation

## Executive Summary

**Report date:** 2026-08-07
**Environment:** Publishprep (`https://publishprep.acs.org`)
**Trigger:** Reports of intermittent "SSO account creation" failures during registration on prod
**Method:** Stress-tested registration with already-used ACS IDs, 25 simulated users × up to 3 retries each (75 total attempts)
**Result:** Reproduced the exact production error once (1/75, ~1.3%) and identified the root-cause mechanism — a client-side race condition, not backend SSO instability.

**Bottom line:** The "ACS SSO account creation returned failure status... SSO account creation failed" error is the backend correctly rejecting a genuine duplicate ACS ID. It only surfaces when the registration form's duplicate-ID pre-check (`checkuserexists`) hasn't resolved yet by the time the user finishes the form and clicks **Register**. When the pre-check wins the race (74/75 attempts here), the user instead sees a clean inline error ("That ACS ID is already in use") and no backend call is made at all.

---

## Background

The user-facing registration flow (`https://publishprep.acs.org/app/login?code=1000&state=register`) validates the ACS ID field live: on blur, the frontend calls

```
GET /core/usermanagement/user/checkuserexists?user=<acsId>&profileid=acs
```

- `200 OK` → ACS ID is taken → UI shows *"That ACS ID is already in use. Please select another."* and blocks submission.
- `404 Not Found` → ACS ID is available → form proceeds normally.

If the user finishes filling the rest of the form and clicks **Register** *before* this check resolves, the frontend does not wait for it — it submits directly to:

```
POST /core/usermanagement/user/createuser?profileId=acs
```

If the ACS ID is genuinely already registered, the backend has its own duplicate check (presumably against the SSO/identity provider) and rejects the request there instead — which is what produces the error the team has been seeing on prod.

---

## Test Design

- **Script:** `tests/system/specs/auth/registration-stress.spec.ts` (gated behind `STRESS_TEST=1`, does not run in normal CI)
- **ACS ID pool:** all IDs from `tests/system/fixtures/auth/auth-account2-acsid.json` and `auth-account3-acsid.json` — real, already-registered accounts used elsewhere in this test suite
- **Slots:** 25, cycling through the ID pool
- **Retries:** up to 3 tries per slot **using the same ACS ID** each time (to test whether a retry ever "gets lucky" and succeeds, or ever slips past the duplicate check)
- **Per attempt, captured:**
  - the `checkuserexists` response status (`200` / `404` / `no-response` if it didn't resolve within 15s of filling the field)
  - the `createuser` response (status + body), if the form actually submitted
  - a screenshot of the page state
- **Classification per attempt:**
  - `blocked_duplicate` — client-side check caught it (fast or slow), no backend call made
  - `sso_failure` — reached `createuser`, backend rejected it with the SSO error text
  - `success` — registration actually completed
  - `other_reasonable_error` / `unexpected_error` — anything else (automation issue, unrelated error)

### Data-quality fix made mid-investigation

The first run misclassified 36/75 attempts as `unexpected_error`. Cause: several fixture entries carry a human-added suffix marking which test consumed them (e.g. `workflow676377-used`, `ingestion864458-full-regression`) — that suffix isn't part of the real ACS ID. Submitting it literally made the ACS ID field's format validation silently reject the input, so `createuser` never fired. Fixed by stripping the tag (`id.match(/^[a-z]+\d+/i)`) before use. Re-ran clean; see Results below.

A second, smaller misclassification (1 attempt) was caught by screenshot review: the duplicate-check response arrived just after our 15-second capture window, but still fast enough client-side to block the Register click. That attempt was reclassified from `unexpected_error` to `blocked_duplicate`, and the script was patched to check for the late-arriving banner before giving up.

---

## Results (final, corrected run)

75 attempts (25 ACS IDs × 3 tries each):

| Outcome | Count | % |
|---|---|---|
| `blocked_duplicate` | 74 | 98.7% |
| **`sso_failure`** | **1** | **1.3%** |
| `success` | 0 | 0% |
| `other_reasonable_error` | 0 | 0% |
| `unexpected_error` | 0 | 0% |

**No retry ever succeeded** — every slot that hit `blocked_duplicate` on try 1 also hit it on tries 2 and 3. The one `sso_failure` happened on the *first* try of its slot; we did not get a chance to observe whether a subsequent retry of that same ID would have then hit `blocked_duplicate` or repeated the SSO failure (the slot loop stops early only on `success`, not on `sso_failure` — this run's `sso_failure` slot did continue to retry 2 and 3, both of which came back `blocked_duplicate`, i.e. the second and third attempts' pre-check *did* resolve in time).

### The reproduced failure

| Field | Value |
|---|---|
| Slot / try | 1 / 1 |
| ACS ID | `ingestion847813` |
| Timestamp | 2026-08-07T10:25:46.836Z |
| `checkuserexists` status | `no-response` (didn't resolve within the 15s capture window) |
| `createuser` HTTP status | **400** |
| `createuser` response body | `{"errors":["SSO account creation failed."]}` |
| Screenshot | `network-captures/registration-stress-screenshots/slot1-try1-sso_failure.png` — form fully filled, ACS ID field shows no inline error, Register button live |

This is the same error text reported from prod (abbreviated there as "ACS SSO account creation returned failure status. Status: Failed, Errors: SSO account creation failed error message").

---

## Root Cause

This is **a timing race between two independent HTTP calls**, not backend/SSO flakiness:

1. User blurs the ACS ID field → `checkuserexists` fires.
2. User fills the rest of the form (password, name, organization, address) and clicks **Register**.
3. If step 1 hasn't returned by the time step 2 finishes, the frontend has no way to know the ID is taken and submits anyway.
4. The backend's own duplicate check at `createuser` catches it and returns the SSO failure error — correctly, since the ID really is taken.

Whether this triggers depends purely on **relative timing**: how fast the user (or automation) fills the form vs. how fast `checkuserexists` responds. That explains why it's intermittent on prod rather than consistently reproducible — it's sensitive to network latency and backend load on `checkuserexists`, not a stable bug condition. It also means:

- Faster form-fillers (e.g. browser autofill, password managers, or fast typists) are more likely to hit it.
- Any slowdown in the `checkuserexists` endpoint itself (backend load) directly increases the odds of the race being lost.
- **It cannot happen for a genuinely-available ACS ID** — this is specifically a duplicate-ID scenario, so it should only affect users who typo/reuse an ID they (or someone else) already registered, or systems retrying a registration without changing the ID.

## What this rules out

- Not observed: the backend ever *accepting* a duplicate registration (would show up as `success` with a reused ID — 0 occurrences in 75 attempts).
- Not observed: the duplicate check itself being unreliable when it does resolve — every `200` response from `checkuserexists` correctly blocked submission, 74/74 times.
- Not observed: retrying the same ACS ID "getting lucky" into a successful registration — every retry either repeated `blocked_duplicate` or (in the one case) wasn't retried further before we moved on.

---

## Recommendations

**For the frontend/backend team:**
1. Make the **Register** button wait for (or re-verify) `checkuserexists` to resolve for the current ACS ID before submitting, instead of racing ahead — this closes the window entirely.
2. Surface the `createuser` error more specifically when it's a duplicate-ID rejection ("SSO account creation failed" is generic and unhelpful — a real user hitting this at 1:00am would reasonably file a "the site is broken" ticket rather than "oh, I need to pick a different ACS ID").
3. Consider whether `checkuserexists` response time correlates with when these prod errors spike — if it's slow under load, that directly explains a "lot of SSO errors" during peak traffic.

**For QA:**
1. `tests/system/specs/auth/registration-stress.spec.ts` is available for re-runs (`npm run test:registration-stress`, `STRESS_TEST=1`-gated so it's inert in CI). Useful to re-run after any frontend fix to confirm the race is closed.
2. Consider a follow-up run with **concurrent** (parallel) registration attempts rather than sequential — this run intentionally stayed sequential; real prod traffic is concurrent, and concurrency would put more load on `checkuserexists` and likely raise the reproduction rate above 1.3%.
3. If prod logging can surface how often this error fires in a given window, cross-reference against this hypothesis (timing race under load) rather than treating it as random SSO outages.

---

## Retest Log

### 2026-08-12 — post-release retest

**Trigger:** Devs shipped a release on 2026-08-11; re-ran the identical stress test (25 ACS IDs × 3 tries, 75 attempts) to check whether it touched this flow.

| Run | Total | `blocked_duplicate` | `sso_failure` |
|---|---|---|---|
| 2026-08-07 (baseline) | 75 | 74 | **1** |
| 2026-08-12 (post-release) | 75 | **75** | **0** |

**Result:** Clean run — zero reproductions. Encouraging, but **not statistically conclusive** on its own: the baseline rate was already low (~1.3%, 1/75), so even if the race condition were untouched by the release, there's roughly a 37% chance of seeing zero failures in another 75-attempt run just by luck (0.987^75 ≈ 0.37). A single clean rerun narrows the odds but doesn't confirm a fix.

**To get real confidence, one of:**
- Confirm with the dev team whether the 2026-08-11 release actually touched the registration form / `checkuserexists` / `createuser` timing.
- Run a larger batch (150–300 attempts) — if the race is truly closed, it should still be ~0/N; if it isn't, a bigger sample is far more likely to catch at least one more failure.

**Status as of 2026-08-12: inconclusive — leaning fixed, unconfirmed.** Revisit this section on the next retest.

---

## Evidence / Data Sources

- Full attempt-by-attempt log (all 75 attempts, not just failures): `network-captures/registration-stress-results.json` (latest run)
- 2026-08-07 baseline run (archived): `network-captures/previous-run-2026-08-07/registration-stress-results.json` + `previous-run-2026-08-07/registration-stress-screenshots/`
- Per-attempt screenshots (latest run): `network-captures/registration-stress-screenshots/`
- Test script: `tests/system/specs/auth/registration-stress.spec.ts`

**Note:** `network-captures/` is gitignored — these artifacts are local to this machine only. If this needs to go to another engineer or a ticket, the JSON/screenshots should be attached directly rather than assumed to be in the repo.
