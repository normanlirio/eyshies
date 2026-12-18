# Agents (tracked source of truth)

Claude Code discovers subagents in `acs/.claude/agents/`, and `.claude` is
gitignored (root `.gitignore:7`) — so a definition that lives only there is lost
on a fresh clone and invisible to everyone else. These are the canonical copies,
mirroring how `.agents/skills/` backs `.claude/skills/`.

**After editing anything here, sync it into place:**

```bash
cp .agents/agents/*.md acs/.claude/agents/
```

(Skip `README.md` — it is documentation, not an agent. `cp` will copy it
harmlessly; Claude Code ignores a file with no agent frontmatter.)

| Agent | Model | What it does |
|---|---|---|
| `explore-product` | sonnet | Uses the ACS app unscripted and reports defects with evidence. The agentic-QE explorer. Its goal rotation is `.agents/exploration/GOALS.md`. |
| `ci-triage` | sonnet | Investigates one failed GitHub Actions run and reports a root cause. Read-only. |
| `journal-sweep` | sonnet | Answers one question across all 8 journals and returns a per-journal table. Read-only. |
| `implement` | sonnet | Applies one scoped change and verifies it (tsc, lint, the narrowest test script). Edits the working tree; never commits. |

## Why every agent pins `model: sonnet`

A subagent inherits the session model unless its frontmatter says otherwise, so without
these lines a delegated log-read would run on Opus. The split is deliberate and it is the
only way to run two models at once in one session:

- **Main loop (Opus)** — planning, reviewing a diff, root-causing a failure, deciding scope.
- **Subagents (Sonnet)** — reading logs and traces, sweeping files, applying a decided change.

The bigger win is context, not cost: everything an agent reads stays in its own window, so a
200-line trace or an eight-journal sweep never lands in the conversation that has to hold
`acs/CLAUDE.md`. Override per call when a task genuinely needs more — the Agent tool's
`model` argument beats this frontmatter.

`.agents/exploration/GOALS.md` is deliberately NOT copied into `.claude/` — the
agent updates its Log as it works, and a gitignored copy would throw that away.
It lives here, tracked, and is read from this path.
