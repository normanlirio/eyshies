#!/usr/bin/env node
/**
 * Routes explore-product findings into the places the team already reads.
 *
 * The explorer finds things; without this, a human retypes each finding into
 * TEST_BACKLOG.md and the GOALS log, which is the step that silently stops
 * happening. This closes that loop — but deliberately only as far as a
 * REVIEWABLE DIFF: it writes to the working tree and never commits, because an
 * agent with unsupervised write access to the knowledge base can pollute it as
 * easily as fill it.
 *
 *   node scripts/route-findings.js <findings.json> [--dry-run]
 *
 * Input shape (what the agent is asked to emit):
 *   {
 *     "date": "2026-11-24",
 *     "goal": "Walk the manuscript checker ...",
 *     "findings": [
 *       { "class": "SUITE-RISK", "summary": "...", "repro": "...",
 *         "evidence": "...", "route": "backlog" }
 *     ]
 *   }
 *
 * Routing rules — only two destinations, on purpose:
 *   BUG | SUITE-RISK | CONTRACT  -> a TEST_BACKLOG.md item under "Agentic QE findings"
 *   ENV | KNOWN                  -> logged in GOALS.md only; they are not work
 *
 * Idempotent: a finding whose summary is already in the backlog is skipped, so
 * re-running after a partial edit cannot duplicate entries.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BACKLOG = path.join(ROOT, 'TEST_BACKLOG.md');
const GOALS = path.resolve(ROOT, '..', '.agents/exploration/GOALS.md');
const SECTION = '## Agentic QE findings';
// New items are inserted after this marker, so the explanatory note stays
// directly under the heading rather than being pushed below the list.
const INSERT_AFTER = '> cover today; the finding\'s evidence is in the exploration log.';
const ACTIONABLE = new Set(['BUG', 'SUITE-RISK', 'CONTRACT']);

function fail(message) {
  console.error(`route-findings: ${message}`);
  process.exit(1);
}

const [, , inputPath, ...flags] = process.argv;
const dryRun = flags.includes('--dry-run');
if (!inputPath) fail('usage: node scripts/route-findings.js <findings.json> [--dry-run]');
if (!fs.existsSync(inputPath)) fail(`no such file: ${inputPath}`);

let report;
try {
  report = JSON.parse(fs.readFileSync(inputPath, 'utf-8'));
} catch (error) {
  fail(`${inputPath} is not valid JSON: ${error.message}`);
}

const findings = Array.isArray(report.findings) ? report.findings : [];
if (!report.date || !report.goal) fail('findings file needs "date" and "goal"');
if (!findings.length) {
  console.log('route-findings: no findings in the report — nothing to route.');
  console.log('  (That is a result. Log it against the goal so the run is not mistaken for one that never ran.)');
}

// ── TEST_BACKLOG.md ─────────────────────────────────────────────────────────
let backlog = fs.readFileSync(BACKLOG, 'utf-8');
if (!backlog.includes(SECTION)) {
  backlog += `\n---\n\n${SECTION}\n\n` +
    '> Raised by the `explore-product` agent and routed here by\n' +
    '> `scripts/route-findings.js`. Each line is something the suite does not\n' +
    '> cover today; the finding\'s evidence is in the exploration log.\n';
}

const added = [];
const skipped = [];
for (const f of findings) {
  if (!ACTIONABLE.has(f.class)) continue;
  const line = `- [ ] (${f.class}, ${report.date}) ${f.summary}`;
  // Match on the summary alone: the class or date may be re-reported, the
  // substance is what must not duplicate.
  if (backlog.includes(f.summary)) {
    skipped.push(f.summary);
    continue;
  }
  // Always insert directly after the marker; spacing is normalised once below
  // rather than reasoned about per-insert, which is where the off-by-one blank
  // lines came from.
  backlog = backlog.includes(INSERT_AFTER)
    ? backlog.replace(INSERT_AFTER, `${INSERT_AFTER}\n${line}`)
    : backlog.replace(SECTION, `${SECTION}\n${line}`);
  added.push(line);
}

// Normalise the section once: exactly one blank line between the note and the
// list, and none between consecutive items.
backlog = backlog
  .replace(/(\n>[^\n]*\n)(- \[ \] \()/g, '$1\n$2')
  .replace(/(- \[ \] \([^\n]*)\n{2,}(?=- \[ \] \()/g, '$1\n');

// ── GOALS.md log ────────────────────────────────────────────────────────────
let goals = fs.existsSync(GOALS) ? fs.readFileSync(GOALS, 'utf-8') : null;
let goalRow = null;
if (goals) {
  const counts = findings.reduce((acc, f) => {
    acc[f.class] = (acc[f.class] ?? 0) + 1;
    return acc;
  }, {});
  const summary = Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(', ') || 'none';
  const routed = added.length ? `${added.length} → backlog` : 'nothing routed';
  goalRow = `| ${report.date} | ${report.goal} | ${summary} | ${routed} |`;
  // Dedupe on date + goal, NOT the whole row: the "routed" column legitimately
  // differs between a first run and a re-run, so a whole-row match would never
  // hit and every re-run would append another line.
  const alreadyLogged = goals
    .split('\n')
    .some((l) => l.startsWith(`| ${report.date} | ${report.goal} |`));
  if (alreadyLogged) {
    goalRow = null;
  } else {
    goals = goals.trimEnd() + `\n${goalRow}\n`;
  }
}

if (dryRun) {
  console.log('route-findings: DRY RUN, nothing written\n');
} else {
  fs.writeFileSync(BACKLOG, backlog);
  if (goals) fs.writeFileSync(GOALS, goals);
}

console.log(`route-findings: ${findings.length} finding(s) from ${report.date}`);
for (const line of added) console.log(`  + backlog  ${line}`);
for (const s of skipped) console.log(`  = already in backlog, skipped: ${s}`);
if (goalRow) console.log(`  + goals log  ${goalRow}`);
console.log(
  dryRun
    ? '\nRe-run without --dry-run to write. Review the diff before committing.'
    : '\nWritten to the working tree. REVIEW THE DIFF before committing — nothing here is auto-committed.',
);
