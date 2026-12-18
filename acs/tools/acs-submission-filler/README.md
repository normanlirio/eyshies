# ACS Submission Filler (QA Chrome extension)

A dev/QA-only Chrome extension that fills an ACS journal submission form with one
click, so you don't have to hand-type the same fields while testing. It reuses the
selectors and test data from the Playwright suite (`tests/system/pages/submission/**`
and `tests/system/fixtures/specfile-testdata/acs-es.ts`).

> This folder is git-ignored — it's a local convenience tool, not part of the test suite.

## What it does

On a live `https://publish.acs.org/app/submission…` or
`https://publishprep.acs.org/app/submission…` page, clicking **Fill submission form**
runs these steps (each toggleable in the popup):

1. **Manuscript type** — selects the type in the multiselect dropdown
2. **Title + abstract** — fills the manuscript title and abstract
3. **Radio questions** — clicks configured radio options
4. **File uploads** — uploads the **manuscript file** and **cover letter**. Each
   defaults to the bundled `manuscript.docx` / `coverletter.docx`; pick a file in
   the popup to override, and that choice is remembered (saved in the extension's
   storage) until you hit **reset**. Handles the "Upload file only" metadata modal.
5. **Funding info** — types the funder, picks the typeahead option, fills the grant ID
6. **Details & comments** — fills configured textareas

Progress shows in an on-page log panel (bottom-right). Every step is best-effort:
a selector that no longer matches logs an error and the run continues, so you can
see exactly what filled and what didn't. **It never clicks Submit — review first.**

## Install (unpacked)

1. Go to `chrome://extensions`
2. Enable **Developer mode** (top-right)
3. **Load unpacked** → select this folder (`tools/acs-submission-filler`)
4. Log in and navigate to a submission page, e.g.
   `https://publishprep.acs.org/app/submission?journal=acs-es`
5. Click the extension icon → pick a profile → **Fill submission form**

After editing any file, hit the **reload** icon on the extension card (and refresh
the submission tab so the updated content script re-injects).

## Configure / extend

Everything data-driven lives in [`config.js`](./config.js):

- **`PROFILES`** — one entry per journal (seeded with `acs-es` / Article). Copy a
  profile, change the key/values to add another journal or manuscript type. The
  popup dropdown is populated from these keys automatically.
- **`SELECTORS`** — lifted verbatim from the page objects; if the app markup
  changes, update here (and ideally in the page objects too).
- **`FILES`** — the bundled upload files in `files/`.

The step logic is in [`filler.js`](./filler.js) (`STEPS` object). To add a new
step, add a function there and list its key in `ALL_STEPS` in `popup.js`.

## Limitations

- **File uploads** work by setting `input.files` via `DataTransfer` and firing
  `change` — this works in Chrome but skips the native file chooser. If the app
  ever guards uploads behind a real user gesture, this step may need adjusting.
- **Author information** (add-author + affiliation/organization typeahead) is the
  most complex flow and is **not** wired up in this first version — add it as a
  step in `filler.js` if you need it.
- Values are set the Vue-friendly way (native setter + `input`/`change` events),
  but some debounced typeahead widgets can still be finicky; the funder step types
  character-by-character to compensate.
