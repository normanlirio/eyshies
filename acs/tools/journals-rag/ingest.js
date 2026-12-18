// Journals RAG — ingest.
//
// Parses "2025 Journals.csv", scopes it to the journals under test, builds the
// retrieval index, and writes both to ./data.
//
//   node tools/journals-rag/ingest.js [--csv <path>]
//
// Defaults to "2025 Journals.csv" inside the tool dir. Re-run whenever the
// requirements export changes.
const fs = require('fs');
const path = require('path');
const { parse } = require('./parse');
const { buildIndex } = require('./retriever');
const { JOURNALS } = require('./scope');

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const DEFAULT_CSV = path.join(__dirname, '2025 Journals.csv');
const DATA_DIR = path.join(__dirname, 'data');

function main() {
  const csvPath = arg('--csv', DEFAULT_CSV);
  if (!fs.existsSync(csvPath)) {
    console.error(`CSV source not found: ${csvPath}`);
    console.error('Pass one with --csv <path>, or drop it at "2025 Journals.csv".');
    process.exit(1);
  }

  const csv = fs.readFileSync(csvPath, 'utf8');
  const { records, seenTitles } = parse(csv);

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(DATA_DIR, 'journals.json'),
    JSON.stringify(records, null, 2),
  );
  const index = buildIndex(records);
  fs.writeFileSync(path.join(DATA_DIR, 'index.json'), JSON.stringify(index));

  const counts = {};
  for (const r of records) counts[r.journal] = (counts[r.journal] || 0) + 1;

  console.log(`Ingested ${records.length} requirement rows -> data/journals.json`);
  console.log(`Built ${index.mode}/${index.algorithm} index -> data/index.json\n`);
  console.log('Coverage (in-scope journals):');
  for (const [short, j] of Object.entries(JOURNALS)) {
    const n = counts[short] || 0;
    const flag = n === 0 ? '  ⚠️  NOT in export' : '';
    console.log(
      `  ${short.padEnd(3)} ${j.title.padEnd(45)} ${String(n).padStart(3)} rows${flag}`,
    );
  }

  const scopedTitles = new Set(
    Object.values(JOURNALS).map((j) => j.title.replace(/&amp;/g, '&')),
  );
  const outOfScope = [...new Set(seenTitles)]
    .filter((t) => t && !scopedTitles.has(t.replace(/&amp;/g, '&')));
  if (outOfScope.length) {
    console.log(`\nSkipped ${outOfScope.length} out-of-scope journal(s): ${outOfScope.join(', ')}`);
  }
}

main();
