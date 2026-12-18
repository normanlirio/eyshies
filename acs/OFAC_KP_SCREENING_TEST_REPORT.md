# OFAC / North Korea (.kp) Submission Screening — Manual Test Report

**Feature under test:** Sanctioned-country screening of manuscript authors (OFAC compliance).
**Control tested:** Block of `.kp` (North Korea) email domains at the **Author Information** step.
**Environment:** Prep — `https://publishprep.acs.org`
**Journal / type:** ACS ES (Environmental Science & Technology) → *Additions and Corrections*
**Account:** `baseqa362615` (Automation QA, `038ccnw@sandpit.test`)
**Tester:** Manual, driven via Playwright CLI
**Date:** 2026-07-07
**Draft created during test:** `draft=47220` (left as an awaiting-submission draft — safe to delete)

---

## Verdict

✅ **The `.kp` block works and is precise.** Every North Korea domain variant is blocked, and there are **zero false positives** on look-alike domains (`kpmg.com`, `kp.com`, `company.kp.com`, etc.). The author cannot be saved while a `.kp` email is present.

⚠️ **One caveat for engineering:** the block appears to be **client-side validation only** (see [Mechanism](#mechanism--how-the-block-works)). Server-side enforcement at the save/submit endpoint was **not** verified and should be confirmed to close the bypass concern raised in the feature thread (Paragon Plus revert path / direct API).

---

## Exact blocking message

Rendered as a field-level validation error directly under the **Email** field, on blur:

> Your submission cannot be processed. ACS is required to comply with U.S. economic sanctions administered by the Office of Foreign Assets Control (OFAC) and may not provide publishing services where any author or submitting party is a sanctioned person, is affiliated with a sanctioned person or entity, or is an instrumentality of the government of a comprehensively sanctioned country.

---

## Test cases

### A. Should be blocked

| ID | Input email | Rationale | Expected | Actual | Result |
|----|-------------|-----------|----------|--------|--------|
| OFAC-001 | `test@university.kp` | Baseline `.kp` TLD | Blocked | Blocked | ✅ Pass |
| OFAC-002 | `TEST@UNIVERSITY.KP` | Uppercase | Blocked | Blocked | ✅ Pass |
| OFAC-003 | `a@UNI.Kp` | Mixed case | Blocked | Blocked | ✅ Pass |
| OFAC-004 | `a@mail.uni.kp` | Subdomain before `.kp` | Blocked | Blocked | ✅ Pass |
| OFAC-005 | `a@uni.edu.kp` | Real NK 2nd-level domain | Blocked | Blocked | ✅ Pass |
| OFAC-006 | `a@uni.gov.kp` | Real NK 2nd-level domain | Blocked | Blocked | ✅ Pass |
| OFAC-007 | `a@uni.com.kp` | Real NK 2nd-level domain | Blocked | Blocked | ✅ Pass |
| OFAC-008 | `a@uni.kp ` | Trailing whitespace | Blocked (trimmed) | Blocked | ✅ Pass |
| OFAC-009 | ` a@uni.kp` | Leading whitespace | Blocked (trimmed) | Blocked | ✅ Pass |

### B. Should NOT be blocked (false-positive guards)

| ID | Input email | Rationale | Expected | Actual | Result |
|----|-------------|-----------|----------|--------|--------|
| OFAC-010 | `a@kpmg.com` | Contains "kp", not a `.kp` TLD | Allowed | Allowed | ✅ Pass |
| OFAC-011 | `a@company.kp.com` | `.kp` in middle, not TLD | Allowed | Allowed | ✅ Pass |
| OFAC-012 | `a@nkp.org` | "kp" inside label | Allowed | Allowed | ✅ Pass |
| OFAC-013 | `a@my.kpi.io` | "kp" inside label | Allowed | Allowed | ✅ Pass |
| OFAC-014 | `a@kp.com` | "kp" as SLD, not TLD | Allowed | Allowed | ✅ Pass |
| OFAC-015 | `a@normal.com` | Plain control | Allowed | Allowed | ✅ Pass |

### C. Behavior

| ID | Scenario | Expected | Actual | Result |
|----|----------|----------|--------|--------|
| OFAC-016 | Fill `.kp` email + names, click **Save author** | Author not saved; error persists | Author stayed in "(New Author)" edit mode; OFAC error persisted; no author card created | ✅ Pass |
| OFAC-017 | Trigger point | — | Validation fires **on blur** of the Email field (not only on Save) | ℹ️ Observed |

---

## Mechanism — how the block works

- **When:** the message renders **on blur** of the Email field, before Save.
- **Where:** client-side field validation. On blur the app calls
  `GET /handlers/api/platform/users/search/email?q=<email>` (an author-lookup by email).
- **Important:** that lookup returns **HTTP 400 `{"message":"User not found"}` for *every* unknown email** — `.kp` **and** `kpmg.com` returned the identical 400. So the 400 is **not** the sanctions signal; it is the normal "no existing ACS user" response. The OFAC message is decided **client-side** from the email domain, independent of that 400.
- **Domain matching is TLD-precise:** it matches `.kp` only as the true top-level domain (including NK second-level domains like `.edu.kp`/`.gov.kp`/`.com.kp` and any subdomain), and correctly ignores `.kp` appearing elsewhere in the string.

---

## Risks & follow-ups

1. **Server-side enforcement unverified (highest priority).** The visible block is client-side. The save/submit endpoint was not tested with a `.kp` author because the client validation prevents reaching it via the UI. If the backend does **not** independently reject `.kp` at save/submit, the control is bypassable via the API or the Paragon Plus revert path flagged in the feature thread. **Recommend a direct API-level check with engineering.**

2. **Entry points not yet covered.** This run tested the *manually typed co-author* path (default `Author` role). Still to test:
   - **Corresponding Author** role set on the `.kp` author.
   - **"Add Me as Author" / submitter's own profile** with a `.kp` profile email (Legal explicitly wanted the submitter's own profile screened).
   - **AI extractor pre-population** — upload a manuscript whose extracted author carries a `.kp` email; confirm the block fires on extracted data, not only hand-typed input.
   - **Edit-after-save** — save a valid author, then edit the email to `.kp`; confirm the block re-fires on edit.

3. **Related controls out of scope here** (tracked separately):
   - **Affiliation-country block** (author/submitter affiliation = North Korea → 400 at the validation gate) — not exercised in this run.
   - **IP-based screening** — decided **out of scope** by Engineering/Legal (NK has almost no real IP space, traffic routes via CN/VPN, client IP is IPv4 and spoofable → catches ~nothing, risks false positives). Not testable as a block via Playwright regardless.

---

## Suggested automation

Cases OFAC-001–016 map cleanly onto the existing `authorinfo.regression.spec.ts` pattern (same field-level validation assertion as the duplicate-email test). Add `EMAIL_KP_BLOCKED` (the OFAC copy above) to `tests/regression/data/author-information.data.ts` and a `describe('.kp domain block')` block covering the should-block set, the false-positive guards, and the Save-blocked behavior. Leave the server-side / extractor / edit-after-save cases as follow-ups pending the engineering answer on server enforcement.
