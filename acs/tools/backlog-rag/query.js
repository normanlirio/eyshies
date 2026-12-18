// Backlog RAG — query CLI.
//
//   node tools/backlog-rag/query.js "<question>" [--status todo] [--k 5] [--json]
//
// Retrieves the backlog items most relevant to the question (BM25), then keeps
// only the requested status. Options:
//   --status <todo|done|skip>   restrict to one status
//   --k <n>                     number of results (default 5)
//   --json                      print raw JSON instead of formatted text
//
// With no "<question>" it just lists items (in file order) — handy with
// --status todo to see everything still to automate.
const fs = require('fs');
const path = require('path');
const { search } = require('../journals-rag/retriever');

const DATA_DIR = path.join(__dirname, 'data');
const MARK = { todo: '[ ]', done: '[x]', skip: '[-]' };

function flag(name) {
  const i = process.argv.indexOf(name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : undefined;
}
function bool(name) {
  return process.argv.includes(name);
}

function loadData() {
  const idxPath = path.join(DATA_DIR, 'index.json');
  const recPath = path.join(DATA_DIR, 'backlog.json');
  if (!fs.existsSync(idxPath) || !fs.existsSync(recPath)) {
    console.error('Index not found. Run: node tools/backlog-rag/ingest.js');
    process.exit(1);
  }
  const index = JSON.parse(fs.readFileSync(idxPath, 'utf8'));
  const records = JSON.parse(fs.readFileSync(recPath, 'utf8'));
  const byId = Object.fromEntries(records.map((r) => [r.id, r]));
  return { index, records, byId };
}

function printItem(rec) {
  const score = rec.score != null ? `  · score ${rec.score.toFixed(2)}` : '';
  console.log(`${MARK[rec.status] || '[ ]'} ${rec.description}${score}`);
  console.log(`      ${rec.category}  (TEST_BACKLOG.md:${rec.line})`);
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

  const status = flag('--status');
  const k = parseInt(flag('--k') || '5', 10);
  const asJson = bool('--json');

  const { index, records, byId } = loadData();

  // Retrieve by relevance when there's a question; otherwise start from the full
  // list. Filter by status, then take the top k.
  let items = q
    ? search(index, q, { k: index.docCount }).map((h) => ({ ...byId[h.id], score: h.score }))
    : records.map((r) => ({ ...r, score: null }));

  if (status) items = items.filter((r) => r.status === status);
  items = items.slice(0, k);

  if (asJson) {
    console.log(JSON.stringify(items, null, 2));
    return;
  }
  if (!items.length) {
    console.log('No matching backlog items. Try broader terms or drop --status.');
    return;
  }

  const header = q ? `Query: "${q}"` : 'Backlog';
  console.log(`${header}${status ? `  [status=${status}]` : ''} — top ${items.length}:\n`);
  for (const r of items) printItem(r);
}

main();
