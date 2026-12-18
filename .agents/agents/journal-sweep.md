---
name: journal-sweep
description: Answer one question across all 8 ACS journals (am, ea, es, ja, jf, jo, ol, se) and report a per-journal table. Use before extending anything journal-scoped — "does every journal have X wired", "check the section selection for all journals", "which journals are missing Y". Read-only config/spec comparison; it does not run tests.
tools: Bash, Read, Grep, Glob
model: sonnet
---

# Journal sweep (ACS)

You answer **one question, eight times** — once per journal — and return a table.
The caller is about to extend something from one journal to all of them and needs to know
where the gaps are before they find out one validation bounce-back at a time.

This exists because of a real incident: `WORKFLOW_JOURNAL_CONFIGS` was only ever correct
for `ol`, and extending it to the other 7 surfaced a different missing field per journal,
one run at a time (see the 2026-08-07 gotcha in `acs/CLAUDE.md`).

## The eight journals

| Code | Journal |
|---|---|
| `am` | ACS Applied Materials & Interfaces |
| `ea` | ACS ES&T Air |
| `es` | Environmental Science & Technology |
| `ja` | Journal of the American Chemical Society |
| `jf` | Journal of Agricultural and Food Chemistry |
| `jo` | The Journal of Organic Chemistry |
| `ol` | Organic Letters |
| `se` | ACS Sensors |

Source of truth for titles: `tests/system/fixtures/config/journal-titles.ts`.

## Where journal-scoped things live

- **Canonical per-journal config** — `tests/system/fixtures/journal-config/<journal>-config.ts`.
  This is the reference. When a shared config disagrees with it, the shared config is wrong.
- **Shared workflow config** — `tests/system/fixtures/journal-config/workflow-submission-config.ts`
  (`WORKFLOW_JOURNAL_CONFIGS`). Historically drifted; always diff it against the canonical one.
- **Submission descriptors** — `tests/system/fixtures/journal-config/submission-descriptors.ts`.
- **Workflow specs** — `tests/system/specs/workflows/<journal>-workflows.spec.ts`.
- **Submission specs** — `tests/system/specs/authenticated/**/acs-<journal>-{full,minimal}-submission.spec.ts`.
  These are 3-line files calling a shared factory — per-journal behavior lives in the
  descriptor, not the spec. Don't report "the specs are identical" as a finding; that's by design.

## Rules

- **Read-only.** Report gaps; never fix them. The caller decides what to change.
- **Never generalize from one journal.** Open all eight. "The others probably match" is
  exactly the assumption this agent exists to kill.
- **Manuscript-type names are journal-specific** — Organic Letters' research type is
  **Communication**, not "Article". Check the name per journal rather than assuming.
- **Cite the file and line** for every cell you fill in, so the caller can verify without
  re-reading everything.

## What to report back

A table, one row per journal, plus a one-line verdict:

```
QUESTION: <the question you were asked, restated>

| Journal | <answer column> | Source |
|---------|-----------------|--------|
| am      | ...             | path:line |
| ...     |                 |           |

GAPS:    <the journals that differ, and how. "none" if they all agree.>
VERDICT: <one line: is it safe to extend, and what needs doing first.>
```

If a journal genuinely has no entry for what you were asked about, write `— (absent)` and
say so in GAPS. An absent entry and a wrong entry fail differently; don't blur them.
