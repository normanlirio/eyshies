// Journals RAG — query CLI.
//
//   node tools/journals-rag/query.js "<question>" [--journal OL] [--type article] [--k 5] [--json]
//
// Retrieves the requirement rows most relevant to the question. Filters:
//   --journal <SHORT>   restrict to one journal (AM|ES|JA|JF|JO|OL|SE|EA)
//   --type <substr>     restrict to manuscript types containing <substr>
//   --k <n>             number of results (default 5)
//   --json              print raw JSON instead of formatted text
const fs = require('fs');
const path = require('path');
const { search } = require('./retriever');
const { LABELS } = require('./parse');

const DATA_DIR = path.join(__dirname, 'data');

function flag(name) {
  const i = process.argv.indexOf(name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : undefined;
}
function bool(name) {
  return process.argv.includes(name);
}

function loadData() {
  const idxPath = path.join(DATA_DIR, 'index.json');
  const recPath = path.join(DATA_DIR, 'journals.json');
  if (!fs.existsSync(idxPath) || !fs.existsSync(recPath)) {
    console.error('Index not found. Run: node tools/journals-rag/ingest.js');
    process.exit(1);
  }
  const index = JSON.parse(fs.readFileSync(idxPath, 'utf8'));
  const records = JSON.parse(fs.readFileSync(recPath, 'utf8'));
  const byId = Object.fromEntries(records.map((r) => [r.id, r]));
  return { index, byId };
}

function printRecord(rec, score) {
  console.log('─'.repeat(72));
  console.log(`${rec.title} (${rec.code})  ·  score ${score.toFixed(2)}`);
  console.log(`Submission group: ${rec.submissionGroup || '—'}`);
  console.log(`Manuscript type:  ${rec.manuscriptType || '—'}`);
  console.log('');
  for (const [field, label] of Object.entries(LABELS)) {
    if (field === 'submissionGroups' || field === 'manuscriptTypes') continue;
    const val = rec.fields[field];
    if (val) console.log(`  ${label}: ${val}`);
  }
}

function main() {
  // First positional (non-flag, non-flag-value) arg is the query.
  const argv = process.argv.slice(2);
  const flagValueIdx = new Set();
  argv.forEach((a, i) => {
    if (a.startsWith('--') && argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) {
      flagValueIdx.add(i + 1);
    }
  });
  const q = argv.find((a, i) => !a.startsWith('--') && !flagValueIdx.has(i));
  if (!q) {
    console.error('Usage: node tools/journals-rag/query.js "<question>" [--journal OL] [--type article] [--k 5]');
    process.exit(1);
  }

  const journal = flag('--journal');
  const manuscriptType = flag('--type');
  const k = parseInt(flag('--k') || '5', 10);
  const asJson = bool('--json');

  const { index, byId } = loadData();
  const hits = search(index, q, { journal, manuscriptType, k });

  if (asJson) {
    console.log(JSON.stringify(hits.map((h) => ({ score: h.score, ...byId[h.id] })), null, 2));
    return;
  }

  if (!hits.length) {
    console.log('No matching requirement rows. Try broader terms or drop --journal/--type filters.');
    return;
  }
  console.log(`Query: "${q}"${journal ? `  [journal=${journal}]` : ''}${manuscriptType ? `  [type~${manuscriptType}]` : ''}`);
  console.log(`Top ${hits.length} of ${index.docCount} rows:\n`);
  for (const h of hits) printRecord(byId[h.id], h.score);
  console.log('─'.repeat(72));
}

main();
