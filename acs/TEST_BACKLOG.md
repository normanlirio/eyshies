# Test Backlog

- [x] = automated & active
- [-] = skipped
- [ ] = not yet automated

---

## Authentication

### Login

- [x] User should be able to login successfully
- [x] Should land on role selection when logging in as reviewer
- [x] Should show error message when ACS ID is empty
- [x] Should show error message when only the password is filled
- [x] Should show error message when only the ACS ID is filled
- [x] Should reject an ACS ID that is not registered
- [x] Should open the registration form from the Register tab
- [x] Should point "Forgot your password?" at the ACS account site

> Implemented in `tests/system/specs/auth/login.spec.ts` (project `login`,
> `workers: 1`). Active in CI: job `login` in `.github/workflows/acs-auth.yml`
> ("ACS Auth Tests"), a standalone workflow that depends on nothing else and runs
> on the same cron as the regression suite; `login` runs after `logout` there so
> their shared-account sign-ins can't overlap. Reported to Slack as the
> **Login & Logout** field (see `notify-slack` in
> `.github/workflows/acs-ingestion.yml`).

---

## Journal Configuration

### ACS OL - Organic Letters

- [x] Should have the correct sections when selecting Additions and Corrections
- [x] Should have the correct sections when selecting Communication

### ACS JO - Journal of Organic Chemistry

- [x] Should have the correct sections when selecting Additions and Corrections
- [x] Should have the correct sections when selecting Article
- [x] Should have the correct sections when selecting Note

### ACS AM - ACS Applied Materials & Interfaces

- [x] Should have the correct sections when selecting Additions and Corrections
- [x] Should have the correct sections when selecting Article
- [x] Should have the correct sections when selecting Proposal

### ACS ES - Environmental Science & Technology

- [x] Should have the correct sections when selecting Additions and Corrections
- [x] Should have the correct sections when selecting Article
- [x] Should have the correct sections when selecting Correspondence/Rebuttal
- [x] Should have the correct sections when selecting Editorial
- [x] Should have the correct sections when selecting Feature
- [x] Should have the correct sections when selecting Letter to the Editor
- [x] Should have the correct sections when selecting Perspective
- [x] Should have the correct sections when selecting Policy Analysis

### ACS SE - ACS Sustainable Chemistry & Engineering

- [x] Should have the correct sections when selecting Additions and Corrections
- [x] Should have the correct sections when selecting Article
- [x] Should have the correct sections when selecting Comment
- [x] Should have the correct sections when selecting Letter
- [x] Should have the correct sections when selecting Perspective
- [x] Should have the correct sections when selecting Review

### ACS JA - Journal of the American Chemical Society

- [x] Should have the correct sections when selecting Additions and Corrections
- [x] Should have the correct sections when selecting Article
- [x] Should have the correct sections when selecting Communication
- [x] Should have the correct sections when selecting Proposal

### ACS JF - Journal of Agricultural and Food Chemistry

- [x] Should have the correct sections when selecting Additions and Corrections
- [x] Should have the correct sections when selecting Article
- [x] Should have the correct sections when selecting Correspondence/Rebuttal
- [x] Should have the correct sections when selecting Perspective
- [x] Should have the correct sections when selecting Review
- [x] Should have the correct sections when selecting Special Issue Preface
- [x] Should have the correct sections when selecting Viewpoint

---

## Logout

- [x] Verify user is redirected to /app/home after logging out as author
- [x] Verify user is redirected to /app/home after logging out as reviewer - use the reviewer account (`REVIEWER_ACS`) as login, same password.
- [x] Verify user is redirected to /app/home after logging out as author and should be redirected to app/login?code=1000 after clicking Log in
- [x] Verify user is redirected to /app/home after logging out as author and should be redirected to app/login?code=1000 after registering a new account
- [x] Verify user is redirected to /app/home after logging out as reviewer and should be redirected to app/login?code=1000 after clicking Log in
- [x] Verify user is redirected to /app/home after logging out as reviewer and should be redirected to app/login?code=1000 after registering a new account
- [x] Verify user cannot access /app/dashboard after logging out as author
- [x] Verify user cannot access /app/submission?journal=acs-es after logging out as author
- [x] Verify user cannot access /app/dashboard after logging out as reviewer
- [x] Verify user cannot access /app/submission?journal=acs-es after logging out as reviewer

## Author Dashboard

All six implemented in `tests/system/specs/authenticated/author-dashboard.spec.ts` (project
`dashboard`). **The project now runs as account 2, not account 1** — account 1 never gets a
decisioned manuscript, so "Decision Made" is permanently empty there and the View Decision case
could only ever skip. Account 2 rather than account 3 because account 3 is the account every
workflow live-scan resolves first. See the dated gotcha in `CLAUDE.md` for the page map and the
four dead selectors this work found.

- [x] Should be able to search a submission — `should be able to search a submission`: resolves a live card from "Under Consideration", searches its **msc id** (the titles this suite generates are not unique), and asserts the whole board narrows to that one card. Note the filtered-out cards stay in the DOM outside the columns, so the count has to be scoped to `.publication-status__item`.
- [x] Should be able to validate Corresponding Author email and primary affiliation — `should be able to validate Corresponding Author email and primary affiliation`: finds a card that carries a Corresponding Author, clicks the avatar, and asserts the details modal is bound to that author (name matches), shows a well-formed e-mail, lists the Corresponding Author role, and renders a non-empty primary affiliation. The expected values are not hard-coded: these cards belong to other suites.
- [x] Should be able to open view decision modal — `should be able to open view decision modal`: resolves a card in "Decision Made" offering **View Decision**, opens it, and asserts the letter's heading and body both name that manuscript (`Manuscript ID: <id>` and the title) with a `mailto:` recipient — i.e. the modal opened for this card and not a neighbour.
- [x] Should be able to continue submission — `should be able to continue submission`: creates its own draft, clicks **Continue Submission**, and asserts the form reopens on `/app/submission` with the right `journal` and a `draft` id (read as separate search params, never one regex over the query), with the title field holding the draft's title.
- [x] Should be able to delete a manuscript — `should be able to delete a manuscript`: creates its own draft, deletes it through the card's ellipsis → **Delete Draft**, asserts the confirmation copy, commits with **Delete** (not "Confirm"), and asserts the card is gone.
- [x] Should validate awaiting submission count when creating and deleting — `should validate awaiting submission count when creating and deleting`: reads the "Awaiting Submission" counter as a baseline, creates a draft and asserts it goes to `baseline + 1`, deletes it and asserts it returns to `baseline`. Measured as a delta because the account is shared.

> **Known limits, deliberate.** The three draft tests create their own uniquely-titled draft and
> delete it again, so they never act on another suite's card; if the draft cannot be made (the
> submission form sometimes bounces through a ScholarOne SSO round trip, and a 403ing draft save
> cannot make one at all) they `test.skip()` with a loud log rather than redden the nightly. The
> other three resolve a card live and skip if the lane has nothing usable.
>
> The old `@delete-all` "delete all manuscripts" maintenance test was **removed** from this spec: it
> drains the entire "Awaiting Submission" column, which on the workflow account holds dozens of other
> suites' manuscripts. Nothing referenced the tag, and `AuthorDashboard.cleanUpColumn()` is still
> there if a maintenance spec ever wants it.

---

## File Upload

- [ ]

## Author Information

- [-] Should verify adding author and corresponding author
- [x] Should verify Corresponding Author message should dispapper upon adding a Correspinding Author — test `should hide the "at least one Corresponding Author" message once one is added` (`authorinfo.regression.spec.ts:775`): saves an author list with no Corresponding Author, asserts the section-level validation "There must be at least one Corresponding Author - The Corresponding Author is the primary point of contact during submission and review" (`AUTHOR_ERRORS.CORRESPONDING_AUTHOR_REQUIRED`), then adds one and asserts it's gone. Verified live 2026-08-06.
- [x] Should verify currently logged in user can add themselves as Authors by clicking Add Me as Author — test `should add the logged-in user as an author via "Add Me as Author"` (`authorinfo.regression.spec.ts:649`): asserts the form pre-fills Email/First/Last name from the logged-in profile, then saves. Discovered live that "Add Me as Author" also pre-fills an already-verified affiliation (no "Add Affiliation" step needed) and defaults to the plain "Author" role, not Corresponding Author — matches the existing `addSAasCorrespondingAuthor()` page-object helper, which explicitly sets the CA role afterward for flows that need it. Verified live 2026-08-06.
- [x] Should verify User can add multiple Authors
- [x] Should verify User can edit an Author and save changes — merged into the existing delete-author test, now `should be able to edit and delete an author` (`authorinfo.regression.spec.ts:530`): adds+saves an author, edits their email and saves again, asserts the card is still present, then deletes as before. Kept as one test rather than a near-duplicate of `should be able to edit an author that was pre-populated by the extractor` (which covers the same edit-and-save mechanism on an extractor-populated author instead of a manually-added one). Discovered and fixed a real selector bug in the process: `authorRowTrashIcon`/`authorRowEditIcon` (`AuthorInformation.ts`) were unscoped and also matched an expanded row's nested affiliation delete/edit buttons (both use Trash/NotePencil icons) once an author row is left expanded after an edit — scoped both to `.form-entity__header__actions`. Verified live 2026-08-06.
- [x] Should verify User can add different affiliations — duplicate of the Affiliation-section coverage below; every affiliation regression test (`should set a new primary affiliation via the Set Primary link`, `should set a new primary affiliation by dragging it to the top of the list`, `should delete an affiliation`, etc.) adds real affiliations via the shared `addAffiliation` helper. No standalone test needed.
- [x] Should verify User can set primary affiliation by clicking Primary Affiliation link — duplicate of `should set a new primary affiliation via the Set Primary link` (Affiliation section below / `authorinfo.regression.spec.ts:430`). No new test needed.
- [x] Should verify User can by drag and dropping the desired affiliation to top of the list — duplicate of `should set a new primary affiliation by dragging it to the top of the list` (Affiliation section below / `authorinfo.regression.spec.ts:456`). No new test needed.
- [ ] Should verify User can click the Add me as Author and verify fields are pre-populated correctly

## Affiliation

- [x] Should verify valid organization and should prepopulate fields like City, County, Zip — implemented (with 99) as `should prepopulate and disable location fields after selecting an organization`: selects a known org, asserts City/Zip are populated and disabled. Verified green (full regression run) 2026-07-30.
- [x] Should verify fields like City, Country, zip are disabled after selecting an organization — see the consolidated test above. Verified green 2026-07-30.
- [x] Should verify user can save a new affiliation — no standalone test; exercised by the set-primary/drag tests (they add affiliations and assert the resulting cards) and the department/viewport regression tests. Card renders client-side. Verified green 2026-07-30.
- [x] Should verify user can delete an affiliation — `should delete an affiliation`: adds an affiliation, deletes it via the card's trash icon, asserts the card is gone. Dismisses the draft-save 403 toast and hovers the card (delete icon is hover-revealed) before clicking. Verified green 2026-07-31.
- [x] Should verify User can set new primary affiliation by clicking Set Primary link — `should set a new primary affiliation via the Set Primary link`: adds two affiliations, clicks "Set as primary" on the second, asserts it moves to the top and shows the Primary tag. The draft-save 403 toast (automation-only, see memory `project_draft_save_403_wrong_token_scope`) is dismissed via its close "X" before each add and before the Set-Primary click. Verified green (full regression run) 2026-07-30.
- [x] Should verify User can set new primary affiliation by drag and dropping the desired affilation to top of the list — `should set a new primary affiliation by dragging it to the top of the list`: drags the second affiliation's handle above the first; same toast-dismissal handling. Verified green (full regression run) 2026-07-30.
- [x] Should verify typeahead correctly shows correct list of organization depending the input of the user — test `should list organizations matching the typed query in the typeahead`: types a partial org name and asserts a matching organization appears in the typeahead. Verified green 2026-07-29.

---

## Regression

### Author Information

- [x] Should display required field error messages when saving an empty author form
- [x] Should display an error when a duplicate email is used for a second author
- [x] Should display an error when a duplicate affiliation is used for the same author — now the duplicate step of `should validate the affiliation modal for required fields and duplicates` (merged 2026-07-27; see the Affiliation section below).
- [x] Should display an error when there no affiliation upon clicking Save — consolidated into `should display required field error messages when saving an empty author form`, whose empty save already asserts `AFFILIATION_REQUIRED` alongside the other required-field errors (standalone `no affiliation on save` test removed 2026-07-27; a chained second save on the same form commits and navigates to the dashboard, so it can't be re-run on one draft).
- [x] Should display an error on First and Last name when entering invalid characters - Name cannot include special characters. If this author only has one name, enter an asterisk (\*) into the "First or Given Name" field and the single name into the "Last or Family Name" field. — single consolidated test `should display an error on First and Last name when entering invalid characters` (fills and asserts BOTH name fields by input id, since the message embeds both labels and label-based locators would be strict-mode ambiguous). Verified live 2026-07-17.

- [x] Should be able to delete an Author
- [x] Should be able to Edit an author that was pre-populated by the extractor
- [x] Should display an error message when entering invalid email — on Save, an email with an "@" but a missing domain (e.g. `asdasd@`) shows the inline error "Enter a valid email". (Note: values without an "@" or with a domain-like part, e.g. `plaintext` / `abc@def`, are not caught by this inline check — they silently fail the save.) Verified live 2026-07-15.
- [x] Should verify api to http 400 when a new email is entered
- [x] Should verify existing email - Expected behavior should fill up First and Last name: Test data: alex.rivera@stanford.edu, First name : Alex Last Name: Rivera
- [x] Should display an error message when entering invalid First or Given Name — consolidated into the `First and Last name when entering invalid characters` test above (single-field tests removed 2026-07-17).
- [x] Should display an error message when entering invalid Last or Family Name — consolidated into the `First and Last name when entering invalid characters` test above (single-field tests removed 2026-07-17).
- [x] Should verify Corresponding Author checkbox is disabled when a Corresponding Author already exists in the list — test `should disable the Corresponding Author checkbox when a corresponding author already exists` (`authorinfo.regression.spec.ts:736`): the CA role checkbox carries `disabled` on every other author form once one CA exists. The draft-save 403 toast noted below (see memory `project_draft_save_403_wrong_token_scope`) is automation-only and client-side-cosmetic — it doesn't block this assertion.

## Affiliation

- [x] Should verify required fields (oreganization, city, country, zip) — consolidated with the duplicate-affiliation case into one run: `should validate the affiliation modal for required fields and duplicates`. Submitting the modal empty surfaces required errors on **Organization, Country, and City** only; Zip/Postal Code and State carry the `field--required` class but do NOT block an empty submit (they auto-populate from the chosen organization). Verified live 2026-07-27.
- [x] Should verify unique affiliation - Affiliation should only exist once in an Author — covered by the same `should validate the affiliation modal for required fields and duplicates` test: adds the same organization twice to one author and asserts the affiliation-modal validation error. (Replaces the earlier standalone `duplicate affiliation` test.)
- [x] Should verify organization is still valid even it is not known from the system - entering an unknown organization should display "We could not identify your organization. Your entry <org> will still be used as your organization." - test `should show the fallback notice for an unknown organization` types an unrecognized org into the affiliation typeahead and asserts the fallback notice. Verified live 2026-07-28. NB: only the notice is asserted — the "can still be saved & added to the author" half was left out to keep the test simple and non-flaky, because force-clicking Add on the unknown-org modal navigates to the dashboard rather than committing the entry (the free-text org needs a different commit flow: select the typeahead notice item, then supply City/Country manually). Extend later if that save-path coverage is needed.
- [x] Should verify department not exceed 300 characters — test `should reject a Department longer than 300 characters`. The Department input has NO `maxlength` attribute (it accepts the text), so the limit is enforced at submit: with a valid org (auto-fills Country/City) plus an over-length department, clicking Add surfaces a validation error on the Department field. Asserts the error is shown (copy not hardcoded). Verified live 2026-07-28.
- [x] Should verify department does not go out of the viewport when entering a realistic and valid 300 character department name — test `should keep a saved affiliation Department within the viewport for a 300-character name`. Saves an affiliation (valid org auto-fills Country/City) with a realistic, spaced 300-char department, then asserts the SAVED affiliation card wraps the text with no horizontal overflow (`scrollWidth <= clientWidth`) and stays within the viewport. This is the real behavior — a realistic spaced name wraps; the known bug is an unbroken no-space string that overflows past the viewport. Verified live 2026-07-28. (NB: the draft-save 403 toast may appear but doesn't affect the client-side card render / assertion.)
- [x] Should verify Organizations have zip codes — new `Regression - Affiliation` describe in `authorinfo.regression.spec.ts` (`should prepopulate a disabled Zip/Postal Code for "<org>"`), one parameterized test per org over `ORGS_WITH_ZIP_CODE`. Each opens the affiliation modal, selects the org, and asserts the **Zip / Postal Code** field auto-populates (`not.toHaveValue('')`) and is disabled. NB: the DOM label carries spaces around the slash — `Zip / Postal Code`, not `Zip/Postal Code` (this is why the sibling `should prepopulate and disable location fields…` test's zip assert had gone stale). All 5 orgs verified live 2026-08-26.
  - Dr Ernst Kole
  - Glas Trosch Holding AG
  - Doctor A A Mirza
  - ESS Ecology
- [x] Should verify organizations WITHOUT a zip code leave the field empty and editable — mirror test `should leave the Zip/Postal Code empty and editable for "<org>"`, parameterized over `ORGS_WITHOUT_ZIP_CODE`. Selecting such an org still fills and locks City, but the **Zip / Postal Code** field unlocks (`toBeEnabled()`), stays empty, and accepts a typed-in postal code. `University of New South Wales` was moved here from the list above: the exact-name record (Oatley, AU) genuinely has no postal code in the org directory, while every child record does (…Medical Society 2052, …3DXLab 2021, …Faculty of Science 2052) — confirmed live against the typeahead 2026-09-01, which is why the old assert failed in CI. Assert order matters: the field starts out disabled+empty, so check `toBeEnabled()` first (the unlock is the signal the org resolved), then the empty value. Verified live 2026-09-01.
  - University of New South Wales

---

## Sanctions / Country Screening (OFAC)

Compliance screening of manuscript submissions against comprehensively dsanctioned
countries (North Korea). See `OFAC_KP_SCREENING_TEST_REPORT.md` for the full manual
test report and mechanism notes.

### `.kp` email domain block — Author Information

Enforced client-side at the Author Information step; blocks on blur with the
Legal-approved OFAC message. Verified on prep 2026-07-07.

- [x] Should display the exact OFAC sanctions message for a .kp author email
- [x] Should block every North Korea (.kp) email domain variant (casing, subdomains, `.edu/.gov/.com.kp`, whitespace)
- [x] Should not block look-alike domains that merely contain "kp" (`kpmg.com`, `kp.com`, `company.kp.com`, …)
- [x] Should prevent saving an author whose email is a .kp domain
- [x] Should block a .kp email on the Corresponding Author role
- [x] Should block a .kp email via "Add Me as Author" / submitter's own profile
- [x] Should block a .kp email pre-populated by the AI extractor — uploads `manuscript-kp.docx` (built from `manuscript.docx` with the corresponding author's email swapped to `alex.rivera@university.kp`); after extraction, opening the extracted author shows the OFAC block. Verified live 2026-07-17.
- [x] Should re-fire the block when editing a saved author's email to .kp — test `should re-fire the OFAC block when an existing author email is edited to a .kp domain`: uses the extractor to get an author already in the list (valid email), edits the email to `author@university.kp`, and asserts the OFAC block re-fires. (Uses an extractor-populated author rather than a Save-committed one to avoid the 403 draft-save blocker.) Verified live 2026-07-17.
- [ ] Server-side enforcement at save/submit — **blocked on engineering answer**: the visible block is client-side only; confirm the backend independently rejects `.kp` (else bypassable via API / Paragon Plus revert path)

### Affiliation-country block

Server-side check at the validation gate; author/submitter affiliation = North Korea
→ 400 + Legal message. New submissions only.

- [ ] Should block a submission when an author affiliation resolves to North Korea
- [ ] Should block a submission when the submitter's own profile affiliation is North Korea
- [ ] Should allow a submission with a non-sanctioned affiliation (negative control)

### IP-based screening — **out of scope**

Decided against by Engineering + Legal (per feature thread, 2026): North Korea has
almost no real IP space (traffic routes via China / VPNs) and the client IP is
IPv4-only and spoofable, so an IP block would catch virtually nothing while risking
false positives on legitimate authors. Not automatable as a block via Playwright
regardless (source IP is set by the real TCP connection). The most that may exist is
a log/alert-for-Legal signal, which is a backend/audit-log concern, not an E2E test.

- [-] IP block for North Korea submissions (will not implement)

---

## Submission Workflow

- [-] Should be able to save a submission with manuscript title only
- [-] Should be able to add me as an author from Author Information step

---

## Sections - Details and Comments

- [x] Should verify end to end for details and comments
- [x] Should verify all fields show when ticking a specific answer — `should show <field> only when <question> is answered Yes` (`TC_117` / `TC_118`), data-driven over the two conditional fields ACS-ES renders for Additions and Corrections: **Open Access Mandates = Yes** mounts **Open Access Publication Charge Payment**, and **Previous Submission to This Journal = Yes** mounts the **Previous Submission Details** textarea. Each case also flips the answer back and asserts the field unmounts. Verified live 2026-09-28.
- [x] Should verify required fields and unable to proceed to review submission — `should block Review Submission while the required questions are unanswered` (`TC_119`): both questions are flagged "Required" on Review Submission, then answering them clears both. Answers **No** on Open Access Mandates deliberately — "Yes" would mount the charge-payment question, which is required in turn and would leave the section still flagged.

**Where these live:** `tests/regression/specs/details-comments/detailscomments.regression.spec.ts`,
tagged `@regression` so they report on their own Slack line. The end-to-end walkthrough stays in
`tests/system/specs/authenticated/sections/additions-and-corrections/details-comments.spec.ts`.

## Sections - Funding Information

- [x] Should verify end to end for funding information
- [x] Should verify funding info is not required and user can continue to review submission — `should reach Review Submission with the Funding Information left empty` (`TC_120`): fills every other required section first (manuscript + cover letter upload, title, a single corresponding author, both Details & Comments answers), then asserts the form advances to Review with the funding row still empty and no error on it. Needs a 300s timeout because the upload kicks off AI extraction.
- [x] Should verify user can add multiple funding information — `should add multiple funders with their grant IDs` (`TC_121`).
- [x] Should verify grant ID is unique and shows error message "This grant is a duplicate." — `should reject a grant ID repeated on a second row for the same funder` (`TC_122`). **A grant ID is NOT unique on its own:** the duplicate check is keyed on the **funder AND the grant together**, so two _different_ funders may share one grant ID with no error at all (confirmed live 2026-09-28 — see the gotcha in `CLAUDE.md`). Because the typeahead drops a funder that is already picked, two rows can only carry the same funder while it is unset, which is the one shape that reaches this message.
- [x] Should verify Grant ID can be empty — `should accept a funder with no grant ID` (`TC_123`): Review Submission raises nothing on a row that has a funder and no grant.
- [x] Should verify user can add a new row for adding a new funding info by clicking "Add Funder and Grant ID" — `should add a new funding row from "Add Funder and Grant ID"` (`TC_124`).
- [x] Should verify user can delete a row in the funding information — `should delete a funding row` (`TC_125`): deletes the first of two rows and asserts the surviving row kept the second funder's values.

**Where these live:** `tests/regression/specs/funding-information/fundinginfo.regression.spec.ts`,
tagged `@regression`. The end-to-end walkthrough stays in
`tests/system/specs/authenticated/sections/additions-and-corrections/fundinginfo.spec.ts`.

---

## Sections - File Upload

- [x] Should verify end to end for file upload
- [x] Should verify User can upload cover letter — `should upload a cover letter` (`fileupload.spec.ts`): uploads `coverletter.docx` and asserts the field shows the attached file name. Verified live 2026-09-22.
- [x] Should verify Manuscript information is pre-populated successfully upon successfully upload a manuscript — `should pre-populate Manuscript Information from the uploaded manuscript`: asserts Manuscript Title and Abstract after the extractor runs. Uses the **Article** manuscript type, not Additions and Corrections — the latter has no Abstract field, so the case can't be covered there. Verified live 2026-09-22.
- [x] Should verify Author information is pre-populated successfully upon successfully upload a manuscript — `should pre-populate Author Information and affiliations from the uploaded manuscript`: asserts both extracted author cards with their roles (Jordan Smith / Author, Alex Rivera / Corresponding Author), then opens the corresponding author's card and asserts email, first/last name and the extracted affiliation (Stanford University, Department of Chemistry, Stanford). Verified live 2026-09-22.
- [x] Should verify Funding information is pre-populated successfully upon successfully upload a manuscript — `should pre-populate Funding Information from the uploaded manuscript`: needed a new fixture, `manuscript-funding.docx` (`manuscript.docx` plus a Funding section), because the original fixture has no funding statement and the extractor had nothing to read. Asserts both funder names. **Grant IDs are deliberately not asserted — the extractor fills the funder names only and leaves Grant ID blank** (confirmed live 2026-09-22). Verified live 2026-09-22.
- [x] Should verify User can add single "Other file" — `should add a single file under Other Files`. Verified live 2026-09-22.
- [x] Should verify User can add multiple "Other file" — `should add multiple files under Other Files`: both files are picked in a single file-chooser round, which is what the field supports. Verified live 2026-09-22.
- [x] Should verify User can delete an uploaded manuscript file — `should block Review Submission after deleting the Manuscript File`: deletes the uploaded file, clicks Review Submission and asserts the **visible** "Manuscript file is required" message. Verified live 2026-09-22.
- [x] Should verify User can delete an uploaded cover letter file — `should block Review Submission after deleting the Cover Letter`: same shape, asserting "Cover letter is required". Verified live 2026-09-22.
- [x] Should verify User can delete an uploaded other file(s) — `should remove a deleted Other file from the list`: adds two, deletes one, asserts the list drops to the remaining file. Verified live 2026-09-22.
- [x] Should verify User cannot upload an invalide file extension for all File Upload fields — `should reject an invalid file extension for Manuscript File` / `... for Cover Letter` (data-driven over both fields), using the new `invalid-file.png` fixture. **Other Files is deliberately NOT covered: it accepts `.png` in the form with no error** (confirmed live twice on 2026-09-22) — rejection only happens downstream in the platform, so "all File Upload fields" is only true of the two required fields. Worth raising with dev; see the gotcha in `CLAUDE.md`.

**Where these live:** the per-field File Upload cases were moved into the **regression** suite —
`tests/regression/specs/file-upload/fileupload.regression.spec.ts`, tagged `@regression` — so they
report under the **Regression** line in the Slack summary (the `sections` project has no Slack line
of its own; it only rolls into the broad "ACS Tests" result). `should verify end to end for file
upload` stays in `tests/system/specs/authenticated/sections/...`. Run them with
`npx dotenv -e .env -- playwright test --project=setup-auth --project=regression -- --grep "Regression - File Upload"`.

Added beyond the original list (same suite, all verified live 2026-09-23):

- [x] Should verify the designation dropdown offers every option — `should offer every designation for an Other file`: asserts all 5 (Graphic for manuscript / Manuscript PDF File / Other files for Editors only / Supporting Information for Publication / Supporting Information for Review Only).
- [x] Should verify User can set a designation on an "Other file" — `should set a designation on an Other file`: asserts the row shows the placeholder first, then the chosen designation.
- [x] Should verify an undesignated "Other file" blocks the submission — `should block Review Submission while an Other file has no designation`: designates only one of two files, asserts the visible "Each file must have a valid designation." on Review Submission, then designates the second and asserts the error clears. One designated file is not enough — the message covers the whole list.
- [x] Should verify "Other files" added in separate rounds are appended — `should append to the list when files are added in separate rounds`: the second add does not replace the first, and the first file keeps the designation it already had.
- [x] Should verify re-adding the same "Other file" is ignored — `should ignore an Other file that is already in the list`: **silently deduped — one row, no error.** Deliberately different from the cross-field case below; confirmed live.
- [x] Should verify a name already used by another field is rejected — `should reject an Other file whose name is already used by the cover letter`: the row IS added and "Please rename or delete duplicate files and try again." shows **immediately**, without needing Review Submission.
- [x] Should verify deleting every "Other file" empties the list — `should empty the list when every Other file is deleted`.
- [x] Should verify a name already used by the **Manuscript File** is rejected too — the duplicate case is now data-driven over both single-file fields (`TC_068` cover letter, `TC_113` manuscript file); the rule spans the whole submission.
- [x] Should verify User can change a designation that was already set — `should change a designation that was already set` (`TC_114`): replaces the value and asserts the other row is untouched.
- [x] Should verify User can reorder "Other files" by dragging — `should reorder Other Files by dragging one above another` (`TC_115`): asserts the order swaps and the designation travels with its file. **`dragTo()` does not work on this list** — see the gotcha in `CLAUDE.md`; it needs a stepped mouse drag with pauses.
- [x] Should verify an empty "Other files" list does not block the submission — `should not flag Other Files when none were added` (`TC_116`): Other Files is optional, so no validation is raised on Review Submission.
- [x] Should verify User can replace an uploaded manuscript file — `should replace an uploaded manuscript file with a different one`: deletes the attached file, uploads a different one, asserts exactly one file is attached and it is the replacement.
- [x] Should verify every field the manuscript provides is pre-populated — `should pre-populate every section from a manuscript that declares all the details` (`TC_109`): one upload of `manuscript-funding.docx` on the **Article** type (the only ACS-ES type on this path that renders every extractable field — Additions and Corrections has no Abstract), asserting Manuscript Title, Abstract, both author cards with roles, the corresponding author's email/names/affiliation, and both funders. The per-section tests above each cover one section on one type; this is the only case that sees all four together.
- [x] Should verify a field the manuscript does NOT provide is left empty — `should leave every section the manuscript does not declare empty` (`TC_110`): needed a new fixture, `manuscript-title-only.docx` (title and nothing else). Asserts the title it _did_ find first — that's what proves extraction actually ran — then asserts Abstract, authors and Funder are all empty. **Confirmed live that the empty state is stable over 2 minutes**, so it is a real result rather than a form that hasn't populated yet.
- [x] Should verify re-uploading a manuscript re-populates the fields — `should re-populate the form when a re-upload overrides the existing data` (`TC_111`): populates from `manuscript.docx`, re-uploads `manuscript-alt.docx` (a new fixture sharing no values with it), picks **Override manuscript data with file**, and asserts title/abstract/authors/funder are all the replacement's — and that the first manuscript's author is gone.
- [x] Should verify "Upload file only" does NOT update the fields — `should keep the existing form data when a re-upload is file-only` (`TC_112`): same setup, picks **Upload file only**, then asserts the new file IS attached while title/abstract/authors still hold the FIRST manuscript's values and nothing from the replacement leaked in.

---

## Sections - Editor Preferences

- [x] Should verify adding only non-preferred editors
- [x] Should verify adding multiple preferred and non-preferred editors

---

## Sections - Reviewer Suggestions

All on **ACS ES / Article**, project `sections` (account 1) —
`tests/system/specs/authenticated/sections/article/reviewer-suggestions.spec.ts`.

- [x] Should verify adding multiple preferred reviewers
- [x] Should verify adding multiple non-preferred reviewers
- [x] Should verify preferred and non-preferred reviewers are saved to their correct sections
- [x] Should verify Email, First and Last Name are required — `should require an email and both names before a reviewer can be saved`: Save on an empty form shows "Enter a valid email", "Enter First or Given Name" and "Enter Last or Family Name", and the form stays open. Note an empty name field ALSO shows the special-characters message, so assert the required one specifically.
- [x] Should verify an invalid email address is rejected — `should reject an email that is not a valid address`: "Enter a valid email".
- [x] Should verify a name containing special characters is rejected — `should reject a name that contains special characters`: `John3!` raises the message, a hyphenated surname does not.
- [x] Should verify a known email auto-fills the reviewer's name — `should auto-fill the reviewer name from a known email`: the lookup fires on blur and OVERWRITES anything already typed into First/Last Name. Looks up another pool account (`qaEmailFor(ingestion_account.acsID)`) and takes the expected names from the lookup response — a hardcoded staging profile rotted in a day, and the signed-in user's own address fills from local state with no request at all.
- [x] Should verify a duplicate email in the same list is rejected — `should reject an email already used in the same reviewer list`: "Email already in use", raised on Save (not on blur).
- [x] Should verify an email already used in the other list is rejected — `should reject an email already used in the other reviewer list`: a DIFFERENT message, "That email is already used in Preferred Reviewers", also on Save.
- [x] Should verify Cancel discards a new reviewer — `should discard a new reviewer when Cancel is clicked`.
- [x] Should verify a saved reviewer can be edited — `should update a saved reviewer from the edit form`: the header updates, and saving an edit does not trip the duplicate check against the reviewer's own email.
- [x] Should verify a saved reviewer can be deleted — `should remove a saved reviewer when Delete is clicked`: no confirmation modal, and the other reviewer is untouched.
- [x] Should verify a non-preferred Reason over 100 characters is rejected — `should reject a non-preferred Reason longer than 100 characters`: "Reason cannot exceed 100 characters" blocks the save.
- [x] Should verify a preferred Reason has no length cap — `should accept a preferred Reason longer than 100 characters`: the cap is configured on the non-preferred list only (`maxAllowedReasonCharacterCount` in the journal form API), so the same Reason saves here.
- [x] Should verify saved reviewers survive a reload — `should keep saved reviewers after the draft is reloaded`: reopens the draft by its own `draft=` URL.
- [x] Should verify an email taken by another reviewer is rejected when EDITING — `should reject an email already used by another reviewer when editing`: uniqueness holds on the way back in through the edit form, not just on add.
- [x] Should verify a duplicate email that differs only in capitalisation is rejected — `should reject a duplicate email that differs only in capitalisation, in the same list / in the other list`. **These two are `test.fail()` — the app currently ACCEPTS them (defect found 2026-11-25).** They stay live so the day it is fixed they report "Expected to fail, but passed"; delete the `test.fail()` then.

**Open defect — reviewer emails are not unique (2026-11-25).** `a@b.com` and `A@B.com` are accepted as two different reviewers, in the same list and across the two lists. The check trims whitespace (a trailing space IS caught) but never lower-cases, and an email address is case-insensitive in practice — so the same person can be invited twice. Add (both lists), and edit, are all correctly blocked for an exact match. Pinned by the two `test.fail()` cases above.

**Not covered, and deliberately:** reordering reviewers by dragging (the list has a drag handle; `dragTo()` does not work on this app's lists — see the File Upload reorder gotcha, it needs a stepped mouse drag), and whether the section blocks Review Submission (its `validation` is `null` in the form API, i.e. optional — proving it costs a full form fill, which account 1 cannot complete today).

---

## Sections - Field Type Rendering

- [x] All field types render correctly for ARTICLE manuscript type

---

### Resubmissions Test

**Requirements**

- After submitting the manuscript, the Manuscript under Decision Made will be moved to Under Consideration, losing its old manuscript ID.
- Verify S1 re-ingests a resubmitted manuscript. After the workflow-resubmissions setup resubmits a rejected manuscript (title gets "- Resubmission test"), it moves to Under Consideration with a new manuscript ID. On the owning account, find the card by title, open it, and assert editorial review shows the correct title, submission type, and submitting agent. Precondition:

**pre-conditions**

- workflow-resubmissions setup has run
- Needs to submit a resubmission by clicking the Start Resubmission of a Manuscript of a Journal

- [x] Should verify successful ingestion for Resubmission test for ACS ES
- [x] Should verify successful ingestion for Resubmission test for ACS SE
- [x] Should verify successful ingestion for Resubmission test for ACS AM
- [x] Should verify successful ingestion for Resubmission test for ACS JA
- [x] Should verify successful ingestion for Resubmission test for ACS JO
- [x] Should verify successful ingestion for Resubmission test for ACS JF
- [x] Should verify successful ingestion for Resubmission test for ACS OL
- [x] Should verify successful ingestion for Resubmission test for ACS EA

> Implemented in `tests/system/specs/resubmission-ingestion/resubmission-ingestion.spec.ts` (project `workflow-resubmission-ingestion`). Validated end-to-end (all 8 pass, latest 2026-07-24). Active in CI: job `workflow-resubmission-ingestion` runs after `workflow-resubmissions` (which runs after the reject flow) in `.github/workflows/acs-workflows.yml`.

---

### Transfer Test

**Requirements**

- Same setup as the other workflows: get the msc ids from **Under Consideration**, then go to Scholar1 to process them.
- The transfer workflow has **different ways to transfer depending on the journal**. The process is the same as the other decisions up until the **EIC Immediate Decision** step.
- At that step, select **"Immediate Transfer after Editorial Review"**.
- For **OL** this is checkboxes: selecting the option reveals them, and **acs-ao** (ACS Omega) and **acs-jo** (The Journal of Organic Chemistry) are **automatically selected**.
- Two possible paths from there:
  - If we **do not unselect** a checkbox, the author is offered both journals, so the transfer target has to be chosen on the **Author Dashboard**.
  - If we **do unselect** down to one journal, the dashboard selection becomes trivial.
- **Decision: do not unselect.** Handling that logic in Scholar1 is flaky. Leave the pre-selected checkboxes alone and **select ACS JO on the Author Dashboard** instead.
- **Apply only to OL first**, then AM.
- For **AM** the same decision instead reveals a **"Transfer to:" dropdown** — a single target journal is chosen in Scholar1, so there is nothing left for the author to pick on the dashboard. Transfer to **acs-jo** here as well.

Reference — the panel that appears after picking the decision (checkbox `name`/`class`
attributes carry per-manuscript tokens, so they are not safe to target; the row id
prefix `RTACList_` and the journal label beside each checkbox are the stable parts):

**OL — checkbox panel:**

```html
<tr
  id="RTACList_FSMWG7MfPGx1btaAG9Akov25je3hh3VSEUtNAV6GnTKD"
  style="display: table-row;"
>
  <p class="pagecontents" style="font-weight: bold;">
    Authors will be offered a choice of transfer to journals selected below:
  </p>
  <input
    type="checkbox"
    name="RTAC_79010274_787"
    class="trd25617cb"
    checked=""
  />
  <span class="pagecontents">ACS Omega - acs-ao</span>
  <input
    type="checkbox"
    name="RTAC_79010274_166"
    class="trd25617cb"
    checked=""
  />
  <span class="pagecontents">The Journal of Organic Chemistry - acs-jo</span>
  <!-- …plus ~18 unchecked journals… -->
  <input type="hidden" name="T79010274_REJECT_TRANSFER_TYPE" value="2" />
</tr>
```

**AM — "Transfer to:" dropdown** (the `name`/`id` tokens are per-manuscript; the
`TRANSFER_TO_` prefix and the option text are the stable parts):

```html
<tr>
  <td><p class="pagecontents">Transfer to:</p></td>
  <td>
    <select
      class="pagecontents trd25617sv"
      name="TRANSFER_TO_6qTAczX1m9m6VNVRmXQnQai2ttF6CxyRNKS93QzCJKp3"
      id="TRANSFER_TO_xik_B5CpLwZZdiMitbTtqTF3vnC2ff6oJcU3JD4adGfWmjLG"
    >
      <option value="">Select a site</option>
      <option value="166">acs-jo - The Journal of Organic Chemistry</option>
      <!-- …~35 journals, one option each… -->
    </select>
  </td>
</tr>
```

**pre-conditions**

- A manuscript for the journal is sitting in **Under Consideration** (the live scan resolves it; unsubmit/reject/revision have already drained their own manuscripts by this point).
- Scholar1 editor credentials (`WORKFLOW_USER` / `WORKFLOW_PW`).

- [x] Should commit an Immediate Transfer after Editorial Review for ACS OL
- [x] Should offer the author a transfer to acs-ao and acs-jo (checkboxes left pre-selected)
- [x] Should commit an Immediate Transfer after Editorial Review for ACS AM
- [x] Should transfer to acs-jo via the "Transfer to:" dropdown for ACS AM
- [x] Should select ACS JO on the Author Dashboard to complete the transfer for ACS OL
- [x] Should verify the transferred manuscript for ACS OL after the dashboard selection
- [ ] Should verify the transferred manuscript for ACS AM (no dashboard selection needed — target set in Scholar1)
- [x] Should start the "Awaiting Transferred Submission" draft accepting leaves behind (Continue Submission in the target journal)
- [x] Should COMPLETE that transferred submission (fill the target journal's form and submit) — see **Transfer Ingestion Test** below
- [x] Extend the transfer flow to the remaining journals (es / ja / jf / jo / se) — `ea` is deliberately out of scope (2026-11-17)

> Scholar1 side implemented in `tests/system/setup/workflow.transfer.ts` (project
> `workflow-transfer`, `npx dotenv -e .env -- playwright test --project=workflow-transfer`) for **ol + am**. It scans
> "Under Consideration" live on both accounts, writes what it resolved into
> `transferMscId`, picks the transfer decision, handles the journal's own shape,
> then commits and verifies the Rescind button. Reaching the decision is shared
> (`openTransferDecision`); only the shape differs — OL asserts the panel lists
> acs-ao + acs-jo **without unticking them**
> (`verifyTransferJournalsOffered`), AM sets the dropdown to acs-jo and reads the
> selection back (`selectTransferTarget`, which fails rather than committing a
> transfer still reading "Select a site"). Green locally: OL on three different
> manuscripts (`ol-2026-036927`, `ol-2026-036943`, `ol-2026-03698f`) covering both
> the fresh-manuscript and already-recommended paths, and AM
> (`am-2026-168809`), 2026-09-06.
>
> Deviation from the requirement above: for **OL and AM** the transfer row is
> **not** in the _EIC Immediate Decision_ panel. That link is not reachable on
> OL's details page (clicking it times out; it works for JA), and the row lives in
> the same **Manuscript Information** decision table their reject/revision steps
> already use, reached via Make Recommendation → Immediate Reject → Submit. Worth
> re-confirming before extending to other journals, since each journal may sit on
> a different panel.
>
> Locator gotcha: the row cannot be matched by exact accessible name. It carries a
> **"View Transfer Options"** link beside its label, so its name reads
> "Immediate Transfer after Editorial Review View Transfer Options" —
> `MSCDetails.clickImmediateTransfer()` matches the label as a substring and takes
> the innermost matching row (Scholar1 nests its tables, so every ancestor row
> matches too).
>
> Author side implemented 2026-10-01 in
> `tests/system/setup/workflow.transfer-accept.ts` (project
> `workflow-transfer-accept`, `npx dotenv -e .env -- playwright test --project=workflow-transfer-accept`), driven by
> `acceptTransferOffersOnDashboard()` in
> `tests/system/helpers/WorkflowTransferAcceptance.ts`. It scans "Decision Made"
> on BOTH accounts (account3 preferred, same rule as every other workflow verify —
> the Scholar1 step decides as whichever account owns the manuscript), clicks the
> card's button, picks the target journal in the modal, confirms, and asserts the
> card's status heading flips to **"Transfer Offer Accepted"**. Green live on
> `ol-2026-038029` (account3), 2026-10-01, and on `ol-2026-03742n` (**account2**),
> 2026-10-05 — the latter is the hand-built-PageManager branch, so the
> Demographic-modal handler added in `cfb5e4f` is confirmed on the real page;
> the new draft resolved by `data-qa-id` diff as `7289051`.
>
> **The button is "Respond to Offer", not "Transfer"** — the card reads
> **"Transfer Offered"** until the author responds. It opens a
> **"Transfer Your Manuscript Submission"** modal, wrapped as
> `TransferOfferModal` (`tests/system/pages/home/TransferOfferModal.ts`,
> `pageManager.transferOfferModal`). Two traps in that modal, both handled there:
> the offered journals are **cards, not radio buttons** (clicking one adds
> `.selected`, which is what enables the otherwise-disabled **"Transfer
> Submission"** button — and each card also carries a link-styled button with the
> SAME journal name that opens journal details instead of selecting it, so the
> card is what gets clicked); and the **modal shell renders before its journal
> cards do**, so `waitForOpen()` waits for a card, not just the modal.
>
> Which journals belong here is decided by `TRANSFER_ACCEPT_TARGETS` — **ol only**
> for now, which is a scoping choice, NOT a platform limit. Verified live
> 2026-10-01: after Scholar1 transfers all 8 journals, **every one of them** shows
> a "Transfer Offered" card with a "Respond to Offer" button on the author
> dashboard — am / ea / es / ja / jf / jo / se included. The author still has to
> accept even when Scholar1 already fixed the target via the "Transfer to:"
> dropdown; in that case the modal simply offers the single journal Scholar1
> picked, instead of OL's two. To extend, add each journal's target title to
> `TRANSFER_ACCEPT_TARGETS` (the dropdown journals' targets are in
> `TRANSFER_TARGETS` in `workflow.transfer.ts` — am/jf/ea/jo -> acs-ao or acs-jo,
> se -> acs-am) and confirm the modal's contents per journal.
>
> Accepting does NOT finish the transfer: the source card stays in "Decision Made"
> reading "Transfer Offer Accepted" (`Organic Letters` struck through, `The Journal
of Organic Chemistry` beside it), and a NEW card appears in **"Awaiting
> Submission"** reading **"Awaiting Transferred Submission"** with a **Continue
> Submission** button. Completing that draft in the target journal is the next
> backlog item above.
>
> **Identify that draft by `data-qa-id`, never by title.** All verified live
> 2026-10-01:
>
> - The draft card has **no `.task__id` element at all** — the msc id belonged to
>   the manuscript in the SOURCE journal and does not carry over. It has no
>   anchors either: "Continue Submission" is a `<button>`, so there is no href to
>   read an id out of.
> - **Titles are not unique.** Every manuscript is titled
>   `<prefix> - ACS_<CODE> <MMDD-HHMM> - <Type>`, so two drafts collide as soon as
>   two manuscripts share a journal, type and minute — and because nothing
>   completes these drafts, they accumulate in one column run after run (3 sat
>   there after a day of testing, two with identical title shape). Extending the
>   flow to 8 journals multiplies that.
> - **Every card carries `data-qa-id`.** On an ordinary card it holds the msc id
>   (`ol-2026-03782a`); on a transferred draft it holds a **numeric publication
>   id** (`7288791`) — a NEW record, not derivable from the source manuscript's id.
>
> So the accept step snapshots the `data-qa-id`s of the transferred drafts already
> in "Awaiting Submission" BEFORE accepting, then resolves its own draft as the id
> that wasn't there before (`AuthorDashboard.getCardsByStatus()`), and
> cross-checks that new card's title against the accepted manuscript's so an id
> diff can't silently latch onto somebody else's transfer.
> `acceptTransferOfferForJournal()` returns `{ mscId, title, draftId }` — `draftId`
> is the handle the downstream "complete the transferred submission" step should
> target (`[data-qa-id="<draftId>"]`). Proven on a run where two same-shaped
> drafts were already parked in the column: it resolved the new `7288792`.
>
> **Starting the draft is implemented (2026-10-05); completing it is not.**
> `acceptTransferOffersOnDashboard()` now accepts and starts in one step
> (`acceptAndStart`), calling `startTransferredSubmission()` with the `draftId`
> the accept just resolved. "Continue Submission" opens
> `/app/submission?journal=acs-jo&id=<draftId>&ext=<GUID>&status=transferredAwaitingSubmission`,
> and the helper asserts `journal`, `id` and `status` as separate `searchParams`
> reads (not one regex — that would pin the param order, the `URLS.register`
> mistake). Verified live on `7289051` (ol -> jo, account2).
>
> Two things completing it will need, both established while mapping this:
>
> - **The form belongs to the TARGET journal**, so a ja->jo draft is filled
>   against JO's config, not JA's — `WORKFLOW_JOURNAL_CONFIGS` drift in a new place.
> - **jo/jf/ea transfer into ACS Omega** — `ao-config.ts` now exists (added
>   2026-10-05), so this is no longer a blocker. ACS Omega offers Additions and
>   Corrections / Article / Perspective / Review, and its form opens with a
>   REQUIRED "Article Publishing Charges" acknowledgement sitting between
>   Manuscript Type and File Upload — wired as `hasArticlePublishingCharges` and
>   ticked in form order by `WorkflowMinimalSubmission.ts`. Note every first
>   navigation to `acs-ao` bounces through a ScholarOne SSO round-trip before the
>   form renders; see the gotcha in `acs/CLAUDE.md`.
>
> Finding these drafts when the accept did NOT happen in the same run:
> `getTransferredDraftsBySourceJournal()` reads the **struck-through source
> journal** (`.task__journal-selection s`) and maps it to a code via
> `sourceJournalCodeOf()`. Never match on the target title — ol/am/es/ja all
> land in JO and jo/jf/ea in ACS Omega. Never match by journal code either:
> `clickCardActionForJournal` scopes by `${journalCode}-`, the msc id prefix,
> which these cards do not have. And the source journal is not an identity on its
> own — account2 held **four** `Organic Letters -> JO` drafts on 2026-10-05, three
> created the same day, because nothing completes them and they accumulate.
>
> Note the id diff only works because the accept and the verify happen inside one
> step. A downstream job that needs `draftId` must be handed it — either by
> staying in this step or by persisting it, the same cross-job rule that bit
> `workflow-revision` (see the 2026-08-06 gotchas in `acs/CLAUDE.md`).
>
> Local-run tip: `globalTeardown` resets the auth files to `{}` after every run, so
> a follow-up run needs a fresh `setup-auth-workflow`. Setting `CI=1` skips that
> teardown **and** empties `ciDeps`, so `CI=1 … --project=setup-auth-workflow` then
> `CI=1 … --project=workflow-transfer-accept` iterates on the accept step alone
> without re-running the Scholar1 transfer for all 8 journals.
>
> Run-ordering gotcha found while validating this: `playwright test --grep` filters
> the tests of the projects you list with `--project`, but **dependency projects
> run their full test set regardless**. Selecting `workflow-transfer-accept` with a
> grep therefore still ran the whole `workflow-transfer` suite (all 8 journals)
> ahead of it. Use `--no-deps` when that matters.
>
> Still open on the Scholar1 side: a downstream dashboard verify running as its own
> CI job would need `acs-workflows.yml` to re-upload the `msc-ids` artifact after
> `workflow-transfer`, the same way `workflow-revision` does. `workflow-transfer-accept`
> itself does not need it — it resolves live and verifies inline.

---

### Transfer Ingestion Test

**Requirements**

Picks up exactly where the transfer workflow stops today. `workflow-transfer`
commits the Scholar1 decision and `workflow-transfer-accept` accepts the offer
and *starts* the draft the acceptance leaves behind — the draft then sits in
**"Awaiting Submission"** reading **"Awaiting Transferred Submission"** and
nothing ever finishes it. This item is the remaining two steps:

1. **Complete the transferred submission** — Continue Submission on that draft,
   fill the **TARGET** journal's form, append a transfer marker to the title and
   submit.
2. **Verify ingestion of the transferred manuscript** — the submitted manuscript
   re-appears in **"Under Consideration"** with a **new msc id under the target
   journal's code**; open it and assert the editorial-review details, exactly
   as `resubmission-ingestion` / `revision-ingestion` do.

**Pre-conditions**

- `workflow-transfer` committed the Scholar1 decision for the journal, and
  `workflow-transfer-accept` accepted the offer — so a
  "Awaiting Transferred Submission" draft exists with a known `data-qa-id`.
- The verify needs a settle wait, but a SHORT one: measured 2026-11-16, a
  transferred manuscript is in "Under Consideration" and fully verifiable about
  four minutes after being submitted. This is **not** the ~50 min a revision
  needs to be re-ingested (`acs/CLAUDE.md`, 2026-10-27) — that lag is for a
  manuscript going back to an editor it already passed through, while this is a
  new submission in the target journal. The CI job waits `sleep 300`.

- [x] Should complete the transferred submission (all 8 source journals, driven
      by the TARGET journal's config)
- [x] Should verify successful ingestion for Transfer test for each journal
- [x] Wire a `workflow-transfer-ingestion` job into `acs-workflows.yml` after
      `workflow-transfer-accept`, with a settle wait

**Design decisions to make before writing any of it** — each of these is a trap
this suite has already paid for once, in a different flow:

- **The form belongs to the TARGET journal.** A ol->jo draft is filled against
  **JO's** `WORKFLOW_JOURNAL_CONFIGS` entry, not OL's. `TRANSFER_ACCEPT_TARGETS`
  (`tests/system/helpers/WorkflowTransferAcceptance.ts`) already maps every
  source journal to its target, so the config lookup is keyed on the target
  code, not on the journal the step is iterating. Getting this backwards is the
  2026-08-07 `WORKFLOW_JOURNAL_CONFIGS` drift bug in a new place: it surfaces as
  one Review-Submission "Required" bounce-back per journal, one at a time.
- **jo / jf / ea transfer into ACS Omega**, whose form opens with a REQUIRED
  **"Article Publishing Charges"** acknowledgement between Manuscript Type and
  File Upload (`hasArticlePublishingCharges` in `ao-config.ts`, ticked in form
  order by `WorkflowMinimalSubmission.ts`). Every first navigation to `acs-ao`
  also bounces through a ScholarOne SSO round-trip before the form renders.
- **The draft is identified by `data-qa-id` only.** It has no `.task__id`, no
  msc id and no anchor, and its title is NOT unique. The id exists inside the
  accept step (resolved by diffing the column either side of the accept), so
  completing the submission must either stay in that step or be handed the id —
  the cross-job rule that bit `workflow-revision` twice. The fallback for a run
  that did not do the accepting is `getTransferredDraftsBySourceJournal()`,
  which reads the struck-through **source** journal off the card.
- **A new title marker is needed, and it must go in `TITLE_MARKERS`.**
  `TRANSFER_TITLE_SUFFIX` (" - For transfer") already means something else — it
  DESIGNATES the manuscript `workflow-transfer` should act on, and
  `resolveDesignatedTransfer()` matches it as a substring. The completed
  transfer needs its own marker (e.g. `" - Transfer test"`) for the ingestion
  verify to find the card, appended with the same strip-then-append guard
  `reviseWorkflowManuscript` uses so a manuscript cycling through the chain does
  not accrete suffixes. **Add it to `TITLE_MARKERS` in
  `tests/system/helpers/workflow.config.ts`, never as a loose constant** —
  that is exactly how `TRANSFER_TITLE_SUFFIX` broke both ingestion verifies for
  a week in 2026-10 (`submissionTypeFromTitle()` kept its own list).
  A marker ending in "transfer" is also a substring hazard against
  `" - For transfer"`; check both directions before picking the wording.
- **`submissionTypeFromTitle()` will be WRONG for a transfer, and this is the
  one assertion that cannot be copied from the other two ingestion specs.**
  `assertReingested()` derives the expected manuscript type from the title's
  last segment, and the title carries the **source** journal's type — OL's is
  **Communication**, while the manuscript is now submitted in JO, whose research
  type is **Article**. Either assert the target journal's type explicitly, or
  re-write the type segment when completing the form. Do not discover this as a
  red `toHaveText` and "fix" it by relaxing the assertion.
- **The title's `ACS_<CODE>` token stays the SOURCE journal's**, so
  `AuthorDashboard.getResubmittedManuscriptTitle(code, column, marker)` finds
  the card when keyed on the source code even though the manuscript now lives in
  the target journal. Convenient, but say so in the spec — a reader will
  otherwise assume the code is the journal the card belongs to.
- **Verify on BOTH accounts.** `workflow-transfer` / `-accept` act as whichever
  account owns the manuscript, so a single-account verify misses everything the
  other owns (the 2026-08-14 bug). `verifyReingestedManuscript()` in
  `workflow.helpers.ts` already does the dual-account scan plus the account2
  demographic-modal handler — reuse it rather than writing a third copy.
- **Skip on the same condition the upstream step skipped on.** If no transfer
  was completed for a journal, the verify must skip, not fail — the rule
  `revision-ingestion` learned on 2026-11-09 and `resubmission-ingestion` on
  2026-11-13. Transfer has no `transferMscId` written by the accept step today,
  so the record will have to be a small artifact of its own (the
  `resubmitted.json` / `resubmitted-journals` pattern in
  `workflow.resubmitted.ts`) rather than `msc-ids.json` — re-uploading
  `msc-ids` from this job would race the revision jobs. Keep EMPTY ("ran,
  transferred nothing" -> skip all) distinct from ABSENT ("no artifact" ->
  verify everything, loud warning), or a missing artifact reads as a green no-op.
- **Read the census line, never the pass/fail.** These steps `test.skip()`
  inside the test, so a job that touched nothing still reports `passed` — the
  trap that has now caught `workflow-transfer`, `workflow-resubmissions` and
  `workflow-transfer-accept` in turn.

> **Implemented 2026-11-16.** The submit half lives in
> `tests/system/helpers/WorkflowTransferSubmission.ts`
> (`completeTransferredSubmission`), called from
> `acceptTransferOffersOnDashboard()` — so `workflow-transfer-accept` now
> accepts the offer, starts the draft AND submits it, all in one step. It has to
> be one step: the draft's `data-qa-id` is its only handle and it exists nowhere
> but inside that accept, which is the cross-job rule that bit
> `workflow-revision` twice. The verify is
> `tests/system/specs/transfer-ingestion/transfer-ingestion.spec.ts` (project
> `workflow-transfer-ingestion`, `npx dotenv -e .env -- playwright test --project=workflow-transfer-ingestion`),
> keyed on the new `TRANSFER_SUBMITTED_SUFFIX` (" - Transfer test") and skipping
> the journals `transferred.json` says had no transfer this run.
>
> **Verified live 2026-11-16, all three target journals** — the completion is
> journal-agnostic, so what needed proving was one submission per target shape:
> `ol -> JO` (hybrid, manuscript-info radios), `jo -> ACS Omega` (open access,
> charges acknowledgement, its own field set) and `se -> ACS AM` (section
> selection). Then the whole step end to end: two pending offers (es, ja on
> account2) accepted, started and submitted in 3.6m, with `transferred.json`
> written for both.
>
> What the draft actually looks like, and the five traps in filling it, are in
> the 2026-11-16 gotcha in `acs/CLAUDE.md` — read that before changing this. The
> short version: the draft arrives PRE-POPULATED (files, title, abstract,
> authors, funders) so nothing is re-uploaded, but every question the TARGET
> journal asks and the source did not comes through blank, and three of those
> block Review Submission.

---

### Pre-checks

- [x] Implement a self-healing health check for accounts 2 and 3 before running the tests

1. Make sure they are able to login successfully
2. Check if account is still usable by checking the Under Consideration swimlane, if it's empty and all manuscripts are all under Awaiting Submission swimlane.
3. There is a catch, we need to know if the account is new or broken. we can cross check test-config.ts and auth-\*-acsid.json. If it's new, there's should be nothing on Author Dashboard, that's the easiest tell.
4. If the account is broken use a new account under auth-\*-acsid.json
5. Apply to accounts 2 and 3

> Implemented as a self-heal folded into `setup-auth` (the first thing every run
> executes), so a rotation is in place before any downstream project starts. For
> accounts 2 & 3, `auth.setup.ts` calls `selfHealAccount()`
> (`tests/system/helpers/AccountSelfHeal.ts`): it verifies the configured ACS ID
> can log in **and** its Author Dashboard loads; if not, it rotates to the next
> unused ID in that account's pool (`auth-<account>-acsid.json`), re-verifies,
> retires the old ID (`-used`), records the new one in `active-accounts.json`, and
> logs the swap (`[self-heal] … SWAPPED account …`). `test-config.ts` reads
> `active-accounts.json` so every downstream reader (auth.setup, workflow.data,
> ACSTestHelper) uses the healthy account; the file rides the CI `auth-state`
> artifact, so the swap propagates to every downstream job — **no CI YAML change
> needed**. Verified live on staging 2026-08-12: happy path (both accounts healthy,
> no change) and rotation path (seeded a broken ID → swapped to a working pool ID).
>
> Deviation on step 2/3: "fine" here means **functional** (logs in + dashboard
> loads), not **empty**. These shared accounts legitimately accumulate ~100
> manuscripts in "Under Consideration" across runs, so emptiness is not a health
> signal — only the ability to authenticate and reach the dashboard is. An empty
> dashboard (the "new account" tell) is therefore a healthy pass, not a rotation
> trigger. Swimlane counts can be reinstated as a stricter/soft signal later if
> the team wants used-up accounts flagged for rotation.

# Chrome Extension

- combine the extensions for ASM and ACS.
- Have dropdown to select which project
  - ACS
  - ASM
- When ASM is selected show to options to our current chrome extension
- When ACS is selected show these options as dropdown
  - Workflows
  - Submissions
- When Submissions is selected
  - Just the the ASM, use the ACS submissions filler
- When Workflows is selected, show these options
  - Unsubmissions
  - Resubmissions
  - Revisions
  - Transfer
  - Invited (Not yet implemented)
- When selecting a workflow, except **Invited**, show a dropdown which Batch 0 Journal they would want to use and show an input box that the User needs to put an MSC ID, then process the workflow
- For Invited, place an input where a User can place their email

> Implemented as `tools/chronoshub-qa-filler/` — one extension carrying both
> submission fillers plus the Scholar1 editor workflows. The two original
> extensions (`tools/acs-submission-filler`, `tools/asm-submission-filler`) are
> left in place, unchanged.
>
> The popup is the cascade above: **Project** (ACS / ASM) → for ACS, **Submissions
> or Workflows**. Submissions reuses each project's existing filler verbatim
> (same profiles, steps, file pickers, MAIN-world upload hook). Workflows offers
> Unsubmission / Resubmission / Revision / Transfer / Invited, then a **Batch 0**
> journal dropdown (am, es, ja, jf, jo, ol, se — batch A's `ea`/`cz` are a
> one-line addition) and a Manuscript ID box. Invited renders its email input and
> is disabled, as specified.
>
> A workflow run drives the Scholar1 tab the user is already signed in to, doing
> exactly what the suite does for that journal: Home → select journal →
> quick-search the id → view details → the journal's own preparation steps →
> pick the decision row → Commit Decision → Send and Commit → confirm the
> **Rescind** button. The per-journal quirks are ported from the step tables in
> `workflow.reject.ts` / `workflow.revision.ts` / `workflow.transfer.ts` (`es`/`jo`
> need no preparation, `am`/`ol`/`se` need a recommendation first, `jf` needs an
> Executive Editor, `ja` uses the EIC Immediate Decision panel; transfer targets
> differ again per journal).
>
> Design note worth not re-deriving: the orchestration lives in the **service
> worker**, not a content script. Scholar1 is server-rendered, so nearly every
> click is a full navigation that would tear a content script down mid-flow. The
> worker survives, injects one self-contained DOM operation at a time into **all
> frames** (keeping the first frame that answers — that is how Scholar1's nested
> frames are handled), and re-stubs `window.confirm` after every navigation,
> since an extension cannot accept native dialogs the way `page.on('dialog')`
> does.
>
> **All four workflows verified end-to-end against live Scholar1 on AM**
> (2026-09-29), by loading the extension into Chromium and invoking its own
> runner — one distinct manuscript each: unsubmission `am-2026-16960p`,
> resubmission `am-2026-16954s`, revision `am-2026-16950r`, transfer
> `am-2026-16945r` (target `acs-jo`), plus `am-2026-16913g` for the first
> unsubmit. AM was chosen as the smoke test because it exercises the
> recommendation + Complete-Checklist prepare branch and the dropdown transfer.
>
> **The other six journals are ported but unrun.** Live testing was stopped
> deliberately: every run commits a real editorial decision and moves a
> manuscript out of "Under Consideration" — the swimlane `workflow-setup` scans
> to seed the next CI run — so the cost is real even though the queues are deep
> (AM's held 72; 4 were used). Candidates were picked to exclude every id
> recorded in `msc-ids.json`, so no CI-reserved manuscript was touched. Branches
> still unproven, in rough risk order: **ja** (the only EIC-Immediate-Decision
> panel, for all three decisions and its checkbox transfer), **jf** (the only
> Assign-Executive-Editor prepare), **ol/se** (recommendation-first without AM's
> checklist skip), **es/ja** (the only checkbox transfer panels; `ol` is the only
> leave-as-pre-ticked case), **jo** (identical to `es`/`am`, lowest risk).
> Invited is unimplemented by design.
>
> Re-running the matrix later: the pool is easy to rebuild — the dashboard queue
> **"Awaiting Executive Editor Assignment"** per journal lists undecided
> `Test Ingestion` manuscripts (10+ each). A **Title** quick-search does NOT
> work for this: Scholar1 matches titles exactly, so "Test Ingestion" returns
> zero.
>
> **Verified live 2026-09-30 (v2.0.0): 28/28 — all 7 Batch 0 journals × all 4
> workflows.** Run with the popup blocker ENABLED, so the results reflect a real
> browser rather than an automation profile. Every prepare path was exercised
> (none for es/jo, recommendation for am/ol, SE-tolerant for se, Assign Executive
> Editor for jf, EIC Immediate Decision panel for ja) and all three transfer
> panel styles (ol leaves its pre-ticked offer; es/ja set the checkbox panel;
> am/se/jo/jf set the "Transfer to:" dropdown).
>
> Correction to the note below: the `armPopupCapture` work was NOT wasted. With
> the blocker on, Scholar1's **unsubmit** notification window really is blocked
> (`window.open` returns null) and the capture fallback is what completes the
> unsubmit — every unsubmission run logged "email window was blocked by the
> browser — opening it directly". The **Commit Decision** window, by contrast,
> opens through a different mechanism that is not popup-blocked, which is why the
> two behaved differently and why chasing one hid the other.
>
> State left behind: 7 manuscripts unsubmitted (one per journal). The 21 decision
> runs left only uncommitted form state, so those manuscripts are untouched —
> EXCEPT that the am/ol/se/jf prepare steps genuinely do submit a recommendation
> and, for jf, assign an Executive Editor. Those advance a manuscript in the
> editorial workflow without decisioning it.
>
> **Scope decision (2026-09-29): the extension does NOT commit decisions.**
> Resubmission / Revision / Transfer now do every step up to and including the
> decision row and the "Other" reason, then stop with **Commit Decision** waiting
> for a person. The tool exists to save the team clicking, not to make editorial
> decisions: committing is irreversible, it is the one step worth a human's eyes,
> and it runs through Scholar1's email window — the least reliable part of the
> flow and the source of every late bug below. Unsubmission still completes, as
> it has no Commit Decision step. Shipped as v2.0.0; `commitAndVerify`,
> `clickCommitDecision` and `clickSendAndCommit` are gone.
>
> Consequence worth knowing: the earlier "PASS" rows below were full commits, so
> those manuscripts really are decisioned — but that path no longer exists in the
> tool, and the email-window bugs it hit are now moot for the decision workflows.
>
> **The most important finding, and the one that made the early "passes"
> worthless: Scholar1's email window is a `window.open`, and a real browser
> blocks it.** Commit Decision, Send-and-Commit and the unsubmit notification all
> go through `window.open(url, name, 'width=900,height=775')`. An extension's
> clicks are synthetic, so they carry no **user activation**, and Chrome's popup
> blocker kills that window and returns `null` without any error — so the
> decision is never committed. The fix (`armPopupCapture` / `takeCapturedPopup`,
> v1.2.0) intercepts `window.open`, keeps the resolved URL, hands Scholar1 a stub
> handle so its own code doesn't throw, and lets the runner open that URL as an
> ordinary tab, which the blocker does not govern.
>
> **Playwright hides this entirely** — it launches Chromium with
> `--disable-popup-blocking`, so every popup opens and the extension looks fine.
> Any driver testing this extension must pass
> `ignoreDefaultArgs: ['--disable-popup-blocking']`. Measured both ways: default
> profile → `window.open` opened, tab appeared; blocker enabled → `window.open`
> returned `null`, no tab. **Lesson: an automation profile is not a browser.**
> Treat a green run under Playwright as evidence about Playwright, not about the
> user's Chrome, whenever the feature depends on user activation (popups,
> clipboard, fullscreen, autoplay, downloads).
>
> Three further Scholar1 findings from the first live run, all worth not re-deriving:
>
> 1. **The quick search is not `MS_SEARCH_QUICK_MANUSCRIPT_ID`.** The admin page
>    has two search widgets. Scholar1's `quickSearch()` reads `#selected_option`
>    (type; `0` = Manuscript ID) and `#QUICK_SEARCH_HEADER_SEARCH_TEXT` (text)
>    _by id_, and never touches `MS_SEARCH_QUICK_MANUSCRIPT_ID` — the input the
>    Playwright suite fills and submits with **Enter**, through that widget's own
>    handler. Filling that one and pressing Search runs with empty criteria,
>    which returns ~2,000 rows instead of an error, so the next step opens row
>    one: an unrelated 2010 manuscript. `hasSearchResults` now requires the
>    results page to mention the requested id, so it fails loudly instead.
> 2. **There is no native submit** — the Search control is a
>    `<button type="button" onclick="quickSearch();">`, so `requestSubmit()` and
>    `form.submit()` are silent no-ops.
> 3. **A click's navigation starts after the tab still reports "complete"**, so
>    waiting only for `complete` settles on the _previous_ page and every probe
>    reads stale markup — which presents as "the link isn't there". `settle()`
>    waits for the navigation to start first, and yes/no questions go through a
>    retrying `probe()`.
>
> None of this touched the Playwright suite — the fixes are entirely inside
> `tools/chronoshub-qa-filler/`.
