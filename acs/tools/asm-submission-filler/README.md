# ASM Submission Filler (QA Chrome extension)

Companion to the ACS filler, for the **ASM** (ChronosHub) submission form at
`https://asm-test.chronoshub.io/app/submission?journal=asmam`.

ASM uses the same ChronosHub component library as ACS (`.form-file` uploads,
`.multiselect-wrapper` dropdowns) but wraps them in a schema-driven `dynamic-form`,
so fields are located by their visible label rather than fixed attributes.

> This is a local convenience tool, not part of the test suite.

## What it does

On a live ASM submission page, **Fill submission form** runs (each toggleable):

1. **Manuscript type** — selects the type in the dropdown (default `Research Article`)
2. **Title / abstract / text fields** — fills Manuscript Title, Abstract, Importance
3. **File uploads** — uploads the manuscript file and cover letter

Progress shows in an on-page log panel (bottom-right). Steps are best-effort and
logged. **It never clicks Submit — review first.**

### File uploads

ASM opens a native file dialog by clicking a detached `<input type=file>`. A
MAIN-world hook (`page-hook.js`) intercepts that click and injects the file
instead — the same technique verified for ACS. Each file defaults to the bundled
`manuscript.docx` / `coverletter.docx`; pick a file in the popup to override, and
that choice is remembered until you hit **reset**.

## Install (unpacked)

1. `chrome://extensions` → enable **Developer mode**
2. **Load unpacked** → select this folder (`tools/asm-submission-filler`)
3. Log in to ASM (`normantest@mailinator.com`; ASM auth is the ChronosHub SSO on
   `connectscience.io`, a two-step email → password flow) and open
   `https://asm-test.chronoshub.io/app/submission?journal=asmam`
4. Click the extension icon → pick a profile → **Fill submission form**

After editing any file, hit **reload** on the extension card and refresh the
submission tab (so both the MAIN-world hook and the content script re-inject).

## Configure / extend

All data lives in [`config.js`](./config.js):

- **`PROFILES`** — one entry per journal (seeded with `asmam`). `fields` are matched
  by label prefix; `uploads` by the `.form-file` button text. Copy a profile to add
  another journal.
- **`SELECTORS`** — the ChronosHub component selectors + the `field-block--*` label
  lookup used by the dynamic-form.

Step logic is in [`filler.js`](./filler.js) (`STEPS`). Author selection, funding,
and reviewer fields exist on the ASM form (`field-block--authorselectionfield`,
etc.) but are **not** wired up in this first version — add them as steps here.

## Verified

The full flow (select type → fill title/abstract/importance → upload manuscript +
cover letter) was verified end-to-end against `asm-test.chronoshub.io`: both files
attach without opening the OS dialog.
