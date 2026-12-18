# Exploration goals (explore-product)

The rotation the `explore-product` agent works through. One goal per run,
~20 minutes each. Pick the next unchecked box, run it, then record the date and
move the box to the bottom of its section.

**How to run one:**

```
explore-product: "<the goal line>"
```

Always tell it to read the relevant "Known gotchas" section of `acs/CLAUDE.md`
first — half of what it would otherwise report is already documented, and a
re-discovery is worse than silence.

## Cadence — the open decision

A weekly run is what turns this from a demo into a practice, and **it is not yet
scheduled**. The honest options, with what each one costs:

| Where it runs | Works today? | Catch |
|---|---|---|
| A person runs one goal a week from Claude Code | **Yes** | Depends on someone remembering; no record unless they update the Log |
| A scheduled cloud agent | Needs setup | Must reach this repo AND the `.env` secrets (`PW`, the ACS ids) — the explorer cannot log in without them |
| A GitHub Actions job | Needs setup | Claude Code is not wired into CI here; the secrets already exist as GitHub secrets, so this is the most durable once built |

Nothing here is blocked on code. It is a decision about where the agent is
allowed to run and which credentials it gets. Until that is made, run it by
hand: one goal a week is enough to keep the rotation moving, and the Log below
is the record.

## Why a rotation and not a checklist

These are not test cases and they have no expected result. They are *places to
go*, chosen because each one is somewhere a scripted test would never look:
a form we only ever drive one way, a page the product team changes often, a path
that only runs at 4am. The value is in revisiting them as the product moves —
so a finished goal goes back in the queue rather than being struck off.

## Priority 1 — surfaces that change under us

These are the SUITE-RISK sweeps. Every entry here has broken CI at least once
by moving without warning (Auth0, the checker redesign, the renamed upload
field). Run these most often.

- [ ] Walk the ACS ES submission form end to end and report anything whose
      label, control type or validation text differs from what `CLAUDE.md`
      documents.
- [ ] Same for the revision/resubmission form — it is a DIFFERENT shape from a
      fresh submission (Response to Reviewers, no Cover Letter) and nothing
      exercises it except the nightly chain.
- [ ] Walk the Author Dashboard: columns, card anatomy, the action menus, the
      author and decision modals.
- [ ] Walk the manuscript checker. Known broken as of 2026-11-18 (offers 5
      journals, none of ours) — re-check whether that has changed before
      anything else here.
- [ ] Walk the login / logout / registration surfaces, including what a
      signed-out user is shown and where "Create an account" leads.

## Priority 2 — behaviour off the scripted path

Same pages, but used the way a confused human uses them. This is where product
bugs live rather than suite risk.

- [ ] Submission form: fill it out of order — answer conditional questions
      before their parent, change a value after validation has passed, reload
      halfway through, open the same draft in two tabs.
- [ ] File upload: the same file in two fields, a file over the size cap, a
      rejected type then a valid one, remove-then-re-add, reorder with files
      still uploading.
- [ ] Dashboard: act on a card while the board is still painting; use the
      browser back button out of a modal; delete a draft from two tabs.
- [ ] Author information: one-name authors, special characters, an email that
      resolves to an existing user, an affiliation the directory does not know.

## Priority 3 — flows only CI normally touches

Expensive and data-dependent. Run these when something downstream is
unexplained, not on a routine cadence.

- [ ] Accept a transfer offer and carry the draft through to submitted.
- [ ] Start a revision from Decision Made and submit it.
- [ ] A full submission in ACS Omega, which has a form the other journals
      do not (Article Publishing Charges, no open-access questions).

## Log

| Date | Goal | Findings | Routed to |
| --- | --- | --- | --- |
| 2026-11-18 | Manuscript checker vs documented page map | 1 SUITE-RISK (5-journal list; whole checker suite blocked) + 4 drift items | `CLAUDE.md` 2026-11-18; dev question open |
