#!/usr/bin/env node
/**
 * ACS_Test_Cases_Documentation.csv is GENERATED from the tests. Do not edit it.
 *
 *   npm run test-cases:generate    rewrite the CSV from the suite
 *   npm run check:traceability     fail if the CSV is stale, or the tags are wrong
 *
 * Every column except Priority is derivable from the code, so the CSV cannot
 * drift: Priority lives in `trace({ priority })` and the rest comes from the
 * tags, the describe block and the file path. That removes a whole class of
 * bug — the file used to be maintained by hand and had fallen 250+ tests behind.
 *
 * What is still worth checking, because generating cannot fix it:
 *   1. every test has exactly one Test Case ID tag, one kind and one priority
 *   2. the suite tag matches the Playwright project the test runs under
 *   3. ids are unique across the repo
 *   4. '@known-defect' carries a defect annotation and is not expected to pass
 *   5. the committed CSV matches what the generator produces
 *
 * Reads the test LIST, so it needs no browsers, no login and no test run.
 *
 * Only projects that have adopted the scheme are generated; rows for suites
 * that have not are preserved verbatim, so adoption can be incremental.
 */

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const CSV = path.join(ROOT, 'ACS_Test_Cases_Documentation.csv');

/**
 * Playwright projects the generator reads. Adoption is per FILE, not per
 * project (see `adoptedFiles`), so adding a project here does not oblige every
 * spec in it to be tagged — only the ones that already are.
 */
const PROJECTS = ['regression', 'sections'];

// Keep in step with TEST_CASE_ID_PATTERN in tests/system/utils/traceability.ts.
const TEST_CASE_ID = /^TC(_\d{3,}|-[A-Z]{2,5}-\d{3,})$/;
const KIND_TO_TYPE = {
  positive: 'Functional',
  negative: 'Validation',
  smoke: 'Smoke',
};
const PRIORITIES = { high: 'High', medium: 'Medium', low: 'Low' };

// Which Module a Test Suite belongs to. Unknown suites fail the run rather than
// emitting a blank cell — adding a suite should be a deliberate one-line edit.
const MODULE_BY_SUITE = {
  'File Upload': 'Submission',
  'Author Information': 'Submission',
  Affiliation: 'Submission',
  'Details and Comments': 'Submission',
  'Funding Information': 'Submission',
  'Reviewer Suggestions': 'Submission',
};

const COLUMNS = [
  'Test Case ID',
  'Module',
  'Test Suite',
  'Test Scenario',
  'Test Type',
  'Priority',
  'File Path',
  'Execution Mode',
  'Status',
];

// ---------------------------------------------------------------------------
// Reading the suite
// ---------------------------------------------------------------------------

function listTests() {
  const given = process.argv.find((a) => a.endsWith('.json'));
  if (given) return JSON.parse(fs.readFileSync(given, 'utf8'));

  const out = execFileSync(
    'npx',
    [
      'playwright',
      'test',
      ...PROJECTS.map((p) => `--project=${p}`),
      '--list',
      '--reporter=json',
    ],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  return JSON.parse(out);
}

/**
 * Flatten the reporter's nested suites into one row per test instance.
 *
 * `spec.file` is relative to Playwright's rootDir (tests/system), so it has to
 * be resolved before it can be compared with the CSV's repo-relative File Path.
 * The describe chain is carried down because the top-level describe is what
 * names the Test Suite.
 */
function flatten(report) {
  const rootDir = report.config?.rootDir || ROOT;
  const repoPath = (file) =>
    path.relative(ROOT, path.resolve(rootDir, file)).split(path.sep).join('/');

  const tests = [];
  const walk = (suite, describes) => {
    for (const spec of suite.specs || []) {
      for (const t of spec.tests || []) {
        if (!PROJECTS.includes(t.projectName)) continue;
        tests.push({
          title: spec.title,
          project: t.projectName,
          describes,
          file: repoPath(spec.file),
          line: spec.line,
          // The JSON reporter strips the leading '@' from tags.
          tags: (spec.tags || []).map((tag) => `@${tag}`),
          annotations: t.annotations || [],
          skipped: t.expectedStatus === 'skipped',
        });
      }
    }
    for (const child of suite.suites || []) {
      walk(child, [...describes, child.title]);
    }
  };
  // report.suites[] is the per-file level; its children are the describes.
  for (const file of report.suites || []) walk(file, []);
  return tests;
}

// ---------------------------------------------------------------------------
// Deriving a CSV row
// ---------------------------------------------------------------------------

const problems = [];
const fail = (check, detail) => problems.push({ check, detail });

const tagValue = (test, prefix) =>
  test.tags
    .filter((t) => t.startsWith(prefix))
    .map((t) => t.slice(prefix.length));

/**
 * The Test Suite is the top-level describe with the project prefix and any
 * sub-topic removed:
 *   'Regression - File Upload - uploading files'      -> 'File Upload'
 *   'Sections - Reviewer Suggestions - form behaviour' -> 'Reviewer Suggestions'
 *
 * The prefix stripped is the test's own project name, so a new project needs no
 * change here as long as its describes are named after it — which is the
 * convention this suite already follows.
 */
function suiteName(test) {
  const top = test.describes[0] || '';
  const prefix = new RegExp(`^${test.project} - `, 'i');
  return top.replace(prefix, '').split(' - ')[0];
}

/**
 * Serial mode is detected by reading the spec, because the JSON reporter does
 * not expose a describe's mode.
 *
 * Per DESCRIBE, not per file: one spec can hold a serial describe and a
 * parallel one, and marking every row in it Serial misreports the parallel
 * half. `{ mode: 'serial' }` anywhere in the file still falls back to marking
 * the whole file Serial — that form can be applied to the file itself, so the
 * safe reading is the pessimistic one.
 */
const serialCache = new Map();
function serialInfo(file) {
  if (!serialCache.has(file)) {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    const titles = new Set();
    const declaration =
      /test\.describe\.serial\s*\(\s*(['"`])((?:\\.|(?!\1).)*)\1/g;
    let match;
    while ((match = declaration.exec(src)) !== null) titles.add(match[2]);
    serialCache.set(file, {
      wholeFile: /mode:\s*['"]serial['"]/.test(src),
      titles,
    });
  }
  return serialCache.get(file);
}

function executionMode(test) {
  const { wholeFile, titles } = serialInfo(test.file);
  const serial = wholeFile || titles.has(test.describes[0]);
  return serial ? 'Serial' : 'Standard';
}

function toRow(test) {
  const where = `${test.file}:${test.line} "${test.title}"`;

  const ids = test.tags.filter((t) => TEST_CASE_ID.test(t.slice(1)));
  const kinds = Object.keys(KIND_TO_TYPE).filter((k) =>
    test.tags.includes(`@${k}`),
  );
  const priorities = tagValue(test, '@priority-');

  if (ids.length !== 1) {
    fail('one id per test', `${where} has ${ids.length} Test Case ID tags`);
  }
  if (kinds.length !== 1) {
    fail(
      'one kind per test',
      `${where} has ${kinds.length} kind tags; expected one of ${Object.keys(KIND_TO_TYPE).join('/')}`,
    );
  }
  if (priorities.length !== 1 || !PRIORITIES[priorities[0]]) {
    fail(
      'one priority per test',
      `${where} has priority tags [${priorities.join(', ')}]; expected one of ${Object.keys(PRIORITIES).join('/')}`,
    );
  }
  if (!test.tags.includes(`@${test.project}`)) {
    fail(
      'suite tag matches project',
      `${where} runs under project "${test.project}" but is not tagged @${test.project}`,
    );
  }
  if (test.tags.includes('@known-defect')) {
    if (!test.annotations.some((a) => a.type === 'defect')) {
      fail(
        'known-defect is linked',
        `${where} is @known-defect with no defect annotation — pass { defect: 'ACS-123' } to trace()`,
      );
    }
    if (!test.skipped) {
      fail(
        'known-defect does not redden the run',
        `${where} is @known-defect but still expected to pass — mark it test.fixme() or test.fail()`,
      );
    }
  }

  const suite = suiteName(test);
  const module = MODULE_BY_SUITE[suite];
  if (!module) {
    fail(
      'suite has a module',
      `"${suite}" (from describe "${test.describes[0]}") is not in MODULE_BY_SUITE — add it in ${path.basename(__filename)}`,
    );
  }

  return [
    ids[0] ? ids[0].slice(1) : '',
    module || '',
    suite,
    test.title,
    KIND_TO_TYPE[kinds[0]] || '',
    PRIORITIES[priorities[0]] || '',
    test.file,
    executionMode(test),
    test.skipped ? 'Skipped' : 'Active',
  ];
}

/**
 * Which spec files have adopted the scheme — any file with at least one Test
 * Case ID tag in it.
 *
 * Adoption is per FILE rather than per project so a suite can be tagged one
 * spec at a time: an untagged file is left alone and its CSV rows (if it has
 * any) are preserved, while in an adopted file EVERY test must be tagged, which
 * the checks below enforce. Without this, listing a project here would demand
 * that all of its specs be tagged in one go.
 */
function adoptedFiles(tests) {
  const files = new Set();
  for (const test of tests) {
    if (test.tags.some((tag) => TEST_CASE_ID.test(tag.slice(1)))) {
      files.add(test.file);
    }
  }
  return files;
}

function checkUniqueIds(tests) {
  const seen = new Map();
  for (const t of tests) {
    for (const tag of t.tags.filter((x) => TEST_CASE_ID.test(x.slice(1)))) {
      const at = `${t.file}:${t.line}`;
      if (seen.has(tag)) {
        fail(
          'ids are unique',
          `${tag} is used by both ${seen.get(tag)} and ${at}`,
        );
      } else {
        seen.set(tag, at);
      }
    }
  }
  return seen;
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/** Minimal RFC-4180 reader — the Test Scenario column contains quoted titles. */
function readCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (c !== '\r') {
      field += c;
    }
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell !== ''));
}

const quote = (cell) =>
  /[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;

const writeCsv = (rows) =>
  rows.map((r) => r.map(quote).join(',')).join('\n') + '\n';

/**
 * Generated rows replace the rows for the spec files this project runs; every
 * other row is preserved untouched so suites that have not adopted the scheme
 * keep their hand-written entries. Output is sorted by Test Case ID so the file
 * is stable whatever order the reporter lists tests in.
 */
function buildCsv(generated, tests) {
  const existing = fs.existsSync(CSV)
    ? readCsv(fs.readFileSync(CSV, 'utf8'))
    : [COLUMNS];
  const [, ...oldRows] = existing;

  const owned = new Set(tests.map((t) => t.file));
  const filePathCol = COLUMNS.indexOf('File Path');
  const preserved = oldRows.filter((r) => !owned.has(r[filePathCol]));

  const all = [...preserved, ...generated].sort((a, b) =>
    a[0].localeCompare(b[0], 'en', { numeric: true }),
  );
  return writeCsv([COLUMNS, ...all]);
}

// ---------------------------------------------------------------------------

function main() {
  const write = process.argv.includes('--write');
  const listed = flatten(listTests());
  if (listed.length === 0) {
    console.error(`No tests found for projects ${PROJECTS.join(', ')}.`);
    process.exit(1);
  }

  const adopted = adoptedFiles(listed);
  const tests = listed.filter((test) => adopted.has(test.file));
  if (tests.length === 0) {
    console.error(
      `No tagged tests found in projects ${PROJECTS.join(', ')} — ` +
        'is trace() being called?',
    );
    process.exit(1);
  }

  const generated = tests.map(toRow);
  const ids = checkUniqueIds(tests);
  const next = buildCsv(generated, tests);
  const current = fs.existsSync(CSV) ? fs.readFileSync(CSV, 'utf8') : '';

  if (problems.length > 0) {
    const grouped = new Map();
    for (const p of problems) {
      if (!grouped.has(p.check)) grouped.set(p.check, []);
      grouped.get(p.check).push(p.detail);
    }
    console.error(
      `Traceability FAILED — ${problems.length} problem(s) across ${tests.length} tests:\n`,
    );
    for (const [check, details] of grouped) {
      console.error(`  ${check}`);
      for (const d of details) console.error(`    - ${d}`);
      console.error('');
    }
    console.error('See "Traceability tags" in CLAUDE.md.');
    process.exit(1);
  }

  if (write) {
    fs.writeFileSync(CSV, next);
    const verb = next === current ? 'unchanged' : 'updated';
    console.log(
      `ACS_Test_Cases_Documentation.csv ${verb} — ${generated.length} generated rows ` +
        `from ${adopted.size} tagged spec file(s), ${ids.size} unique ids.`,
    );
    return;
  }

  if (next !== current) {
    console.error(
      'ACS_Test_Cases_Documentation.csv is STALE.\n\n' +
        '  It is generated from the tests — run:  npm run test-cases:generate\n' +
        '  and commit the result. Do not edit the CSV by hand.\n',
    );
    process.exit(1);
  }

  console.log(
    `Traceability OK — ${tests.length} tagged tests in ${adopted.size} spec ` +
      `file(s) across projects ${PROJECTS.join(', ')}, ` +
      `${ids.size} unique ids, CSV up to date.`,
  );
}

main();
