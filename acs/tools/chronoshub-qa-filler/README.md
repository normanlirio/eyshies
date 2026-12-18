# ChronosHub QA Filler (combined Chrome extension)

One dev/QA extension for both submission fillers **and** the Scholar1 editor
workflows. Replaces having to load `tools/acs-submission-filler` and
`tools/asm-submission-filler` separately (both still exist, unchanged).

> Local convenience tool, not part of the test suite. It never clicks Submit on a
> submission form — review first. The **workflows** do commit real decisions in
> Scholar1.

## The popup, step by step

```
Project ─┬─ ASM ──────────────── ASM submission filler
         └─ ACS ─┬─ Submissions ─ ACS submission filler
                 └─ Workflows ─┬─ Unsubmission ─┐
                               ├─ Resubmission ─┤ Journal (Batch 0) + Manuscript ID
                               ├─ Revision ─────┤
                               ├─ Transfer ─────┘
                               └─ Invited ────── Invitee email (not implemented yet)
```

Your last choices are remembered, so reopening the popup lands you back where you
were.

## Submissions

Unchanged from the two original extensions — same profiles, same steps, same
selectors. Open a submission page, pick a journal profile, tick the steps you
want, hit **Fill submission form**, and watch the on-page log panel (bottom-right).

| Project | Page |
|---|---|
| ACS | `https://publishprep.acs.org/app/submission?journal=acs-es` (or `publish.acs.org`) |
| ASM | `https://asm-test.chronoshub.io/app/submission?journal=asmam` |

**Files.** Manuscript and cover letter default to the bundled `files/*.docx`. Pick
your own in the popup and it is remembered until you hit **reset**. Both fields
are shared across the two projects — they upload the same sample documents.

Uploads work through `page-hook.js`, a MAIN-world hook that intercepts the app's
detached `<input type=file>` click and injects the file instead of opening the OS
dialog.

## Workflows (Scholar1)

Runs the same editor decisions as `tests/system/setup/workflow.*.ts`, for **one**
manuscript instead of all eight journals:

| Popup option | What it sets up | Mirrors |
|---|---|---|
| Unsubmission | unsubmits and sends the notification email | `workflow.unsubmit.ts` |
| Resubmission | selects **Immediate Reject & Resubmit** | `workflow.reject.ts` |
| Revision | selects **Immediate Major Revision** | `workflow.revision.ts` |
| Transfer | selects **Immediate Transfer after Editorial Review** + its target | `workflow.transfer.ts` |
| Invited | — | not implemented |

> **The three decision workflows never click Commit Decision.** They do every
> tedious step in front of it — journal, search, the journal's own preparation,
> the decision row, the "Other" reason, the transfer target — and then stop with
> the form ready and say so. You review it and click **Commit Decision**.
>
> That is deliberate. Committing is irreversible, it is the one step worth a
> human's eyes, and it runs through Scholar1's email window, which is the least
> reliable part of the whole flow. The point of this tool is to save the
> clicking, not to make the decision.

**How to run one:**

1. Sign in to Scholar1 (`https://acs-impl.manuscriptcentral.com/acs/s1login`) as the
   editor account — the extension does **not** log in for you.
2. Leave that tab open and focused.
3. Popup → ACS → Workflows → pick the workflow, the Batch 0 journal, and paste the
   manuscript ID → **Run workflow**.
4. Progress shows in the popup's black log box. You can close the popup — the run
   continues in the background and the log is still there when you reopen it.

Each run does: Home → pick journal → quick-search the manuscript ID → view
details → the journal's own preparation steps → pick the decision row → tick the
"Other" reason → **stop**, with Commit Decision waiting for you. A manuscript
that already carries a decision is reported and left alone.

Unsubmission is the one exception: it completes, because it has no Commit
Decision step — it clicks the unsubmit link and saves the notification email.

### Per-journal quirks (why there is a `PREPARE` table)

Straight from the suite's own step tables — Scholar1 does not reach the decision
table the same way for every journal:

- **es, jo** — the decision table is already there; no preparation.
- **am, ol** — an "Immediate Reject" recommendation has to be submitted first.
  (`am` skips it when the Complete Checklist tab shows the recommendation is done.)
- **se** — same, but tolerates a manuscript whose recommendation is already in.
- **jf** — assign an Executive Editor, submit a reject, then open Manuscript
  Information.
- **ja** — decisions live in the **EIC Immediate Decision** panel, not the table.

Transfer additionally differs in what Scholar1 shows once the row is picked —
`ol` a pre-ticked offer panel (left alone), `es`/`ja` the same panel set
explicitly, and `am`/`se`/`jo`/`jf` a single "Transfer to:" dropdown. That is the
`TRANSFER` map in [`workflows/journals.js`](./workflows/journals.js).

### Batch 0 only

The journal dropdown lists `tests/system/specs/authenticated/batch0/*`: am, es, ja,
jf, jo, ol, se. `ea` and `cz` are batch A — add them to `BATCH0_JOURNALS` in
`workflows/journals.js` if you need them (`ea` behaves like `es`, so it needs a
`PREPARE` entry too).

## Install (unpacked)

1. `chrome://extensions` → enable **Developer mode**
2. **Load unpacked** → select this folder (`tools/chronoshub-qa-filler`)
3. After editing any file, hit **reload** on the extension card, and refresh the
   page you are working on so the content scripts re-inject.

## Layout

```
manifest.json
popup.html / popup.js      the cascading popup
page-hook.js               MAIN-world file-upload hook (shared by ACS + ASM)
acs/config.js  acs/filler.js   ACS submission filler  (selectors from pages/submission/**)
asm/config.js  asm/filler.js   ASM submission filler
workflows/journals.js      journals, workflow list, transfer targets — popup + runner
workflows/page-ops.js      every DOM operation, as one self-contained injected function
workflows/runner.js        service worker: orchestrates a run across page navigations
files/                     bundled manuscript.docx + coverletter.docx
```

**Why the workflow orchestration is in a service worker.** Scholar1 is
server-rendered, so nearly every click is a full page navigation — a content
script driving the flow would be torn down mid-run. The service worker survives,
and injects one small DOM operation at a time through
`chrome.scripting.executeScript`. It injects into **all frames** and keeps the
first frame that answers, which is how Scholar1's nested frames are handled, and
it re-stubs `window.confirm` after every navigation because Scholar1 confirms
almost every decision click.

## Scholar1 quirks worth not re-deriving

- **Scholar1's email window is a `window.open`, and a real browser BLOCKS it.**
  Commit Decision / Send-and-Commit / the unsubmit notification all open through
  `window.open(url, name, 'width=900,height=775')`. Our clicks are synthetic, so
  they carry **no user activation**, and Chrome's popup blocker kills that window
  and returns `null` — silently. The decision is then never committed.
  `armPopupCapture` intercepts `window.open`, keeps the (absolute) URL and hands
  Scholar1 a stub window handle so its own code doesn't throw; the runner then
  opens that URL as an ordinary tab, which the blocker has no say over.

  **This is invisible under Playwright**, which launches Chromium with
  `--disable-popup-blocking`. Any driver used to test this extension MUST pass
  `ignoreDefaultArgs: ['--disable-popup-blocking']`, or it will report passes
  that a real browser cannot reproduce. Proven both ways:

  | profile | `window.open` | popup |
  |---|---|---|
  | Playwright default | opened | appears |
  | blocker enabled (real Chrome) | returns `null` | never appears |


- **The quick search is NOT `MS_SEARCH_QUICK_MANUSCRIPT_ID`.** The admin page
  carries two search widgets. Scholar1's own `quickSearch()` reads exactly two
  elements *by id* — `#selected_option` (search type; `0` = Manuscript ID) and
  `#QUICK_SEARCH_HEADER_SEARCH_TEXT` (the text) — and never looks at the
  `MS_SEARCH_QUICK_MANUSCRIPT_ID` input, which belongs to the other widget. The
  Playwright suite fills that other input and presses **Enter**, which works
  through *its* handler; filling it and pressing Search searches with **empty
  criteria**, returning the journal's entire backlog (~2,000 rows) rather than an
  error — so the next step cheerfully opens row one, a completely unrelated
  manuscript. `hasSearchResults` now insists the results page actually mentions
  the id you asked for, so that can never pass silently again.
- **There is no native submit.** The Search control is a
  `<button type="button" onclick="quickSearch();">`, so `form.submit()` /
  `requestSubmit()` do nothing useful.
- **A click's navigation starts *after* the tab still says "complete".** Waiting
  only for `status === 'complete'` settles on the previous page, and every probe
  after it reads stale markup — which presents as "the link isn't there".
  `settle()` waits for the navigation to *start* first; yes/no questions go
  through `probe()`, which retries.

## Known limits

**Verified live against Scholar1, all 7 Batch 0 journals × all 4 workflows —
28/28 (2026-09-30, v2.0.0).**

| journal | unsubmission | resubmission | revision | transfer |
|---|---|---|---|---|
| am | PASS | PASS | PASS | PASS |
| es | PASS | PASS | PASS | PASS |
| ja | PASS | PASS | PASS | PASS |
| jf | PASS | PASS | PASS | PASS |
| jo | PASS | PASS | PASS | PASS |
| ol | PASS | PASS | PASS | PASS |
| se | PASS | PASS | PASS | PASS |

Run with the popup blocker **enabled**, so it reflects a real browser. All three
transfer panel styles were exercised (ol left its pre-ticked offer, es/ja set the
checkbox panel, am/se/jo/jf set the dropdown), as were all five prepare paths
(none for es/jo, recommendation for am/ol, SE-tolerant for se, Executive Editor
for jf, EIC panel for ja).

- **Invited** shows its email field and is deliberately disabled.
- **Sign-in is yours to do** — for both the submission sites and Scholar1.
- Scholar1 allows one editor session at a time, so don't run this while the
  `ACS Workflow Tests` CI job is running.
