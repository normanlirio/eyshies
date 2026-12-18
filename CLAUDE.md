# CLAUDE.md — Monorepo root

Loaded automatically every session, **in addition to** the project-specific `CLAUDE.md` for
whatever folder you're working in. This file holds only what's shared across both projects.

## Which project am I in? (read this first)

This monorepo contains **two independent** Playwright + TypeScript E2E suites. **Your working
directory decides which one's rules apply:**

| Working under… | Project | Book to follow |
|---|---|---|
| `publisher/` | ChronosHub **publisher** frontend | `publisher/CLAUDE.md` |
| `acs/` | **ACS Manuscript** submission suite (Scholar1) | `acs/CLAUDE.md` |

Claude Code auto-loads the `CLAUDE.md` nearest your working directory *plus* this root file — so
working in `acs/` gives you `acs/CLAUDE.md` + this file, and working in `publisher/` gives you
`publisher/CLAUDE.md` + this file. **The folder routes you automatically; you don't have to ask.**

**The two projects are off-limits to each other.** When working in `publisher/`, don't touch
`acs/`, and vice-versa. Each is owned/maintained separately.

## Layout (monorepo)

```
Automation-Frontend/                    ← repo root
├── publisher/                          ← publisher project  (see publisher/CLAUDE.md)
├── acs/                                ← ACS project         (see acs/CLAUDE.md)
└── .github/workflows/
    ├── publisher.yml                   CI for publisher
    └── acs.yml                         CI for ACS
```

Each project has its own `playwright.config.ts`, `package.json`, `tsconfig.json`, `.env`, and
`tests/`. **Run commands from inside the relevant project folder** (`cd publisher` or `cd acs`).

The VS Code Playwright extension auto-discovers both configs. To toggle: command palette →
**`Test: Toggle Playwright configs`**.

## Shared working rules

These apply to both projects:

- **Always commit to the user's active branch** — never create a new branch unless asked. The user works directly on the active branch and merges via PR.
- **Don't commit on the user's behalf** unless explicitly asked. Apply edits, leave them in the working tree, and report.
- **Don't push** unless explicitly asked.
- The user's email is `nli@chronoshub.io`.
- **Use `npx @playwright/cli` over MCP browser tools** for all browser investigation (selector mapping, page structure, flakiness debugging). MCP is ~4× more expensive in tokens (~114k vs ~27k). Only use MCP when truly interactive multi-step inline feedback is required.
- **Never use `waitForLoadState('networkidle')`, and never use `scrollIntoViewIfNeeded`** — both cause flaky
  tests. This is the canonical statement of both bans; project `CLAUDE.md` files point here rather than
  restating them.

## Available skills

Skills under `.claude/skills/` are auto-discovered by Claude Code. Regenerate with
`npx autoskills -y` (canonical content lives in `.agents/skills/`, the tracked source of truth).

| Skill | Use when |
|---|---|
| **playwright-best-practices** | Writing/debugging tests, flakiness, locators, fixtures, CI/CD, mocking, perf |
| **playwright-cli** | Live browser automation (open, goto, snapshot, eval) for investigations |
| **nodejs-best-practices** | Node design decisions — framework picks, async patterns, architecture |
| **nodejs-backend-patterns** | Express/Fastify middleware, auth, error handling, API design |
| **typescript-advanced-types** | Generics, conditional/mapped types, utility types, type-level work |
| **accessibility** | WCAG audits, screen reader, keyboard nav, a11y fixes |
| **frontend-design** | Building distinctive frontend UIs, components, pages |
| **seo** | Meta tags, structured data, sitemap, search optimization |

Reference a skill explicitly when relevant: "Use playwright-best-practices/debugging/flaky-tests.md for this."
