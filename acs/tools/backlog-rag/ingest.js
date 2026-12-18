// Backlog RAG — ingest.
//
// Parses TEST_BACKLOG.md, builds the retrieval index, and writes both to ./data.
//
//   node tools/backlog-rag/ingest.js [--md <path>]
//
// Defaults to acs/TEST_BACKLOG.md. Re-run whenever the backlog changes.
//
// Reuses the BM25 retriever from the sibling journals-rag tool so both RAG
// tools share one lexical-search implementation.
const fs = require('fs');
const path = require('path');
const { parse } = require('./parse');
const { buildIndex } = require('../journals-rag/retriever');

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const DEFAULT_MD = path.join(__dirname, '..', '..', 'TEST_BACKLOG.md');
const DATA_DIR = path.join(__dirname, 'data');

function main() {
  const mdPath = arg('--md', DEFAULT_MD);
  if (!fs.existsSync(mdPath)) {
    console.error(`Backlog not found: ${mdPath}`);
    console.error('Pass one with --md <path>, or keep it at acs/TEST_BACKLOG.md.');
    process.exit(1);
  }

  const md = fs.readFileSync(mdPath, 'utf8');
  const records = parse(md);

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(DATA_DIR, 'backlog.json'),
    JSON.stringify(records, null, 2),
  );
  const index = buildIndex(records);
  fs.writeFileSync(path.join(DATA_DIR, 'index.json'), JSON.stringify(index));

  const counts = { todo: 0, done: 0, skip: 0 };
  for (const r of records) counts[r.status] = (counts[r.status] || 0) + 1;

  console.log(`Ingested ${records.length} backlog items -> data/backlog.json`);
  console.log(`Built ${index.mode}/${index.algorithm} index -> data/index.json`);
  console.log(
    `Status: todo=${counts.todo}  done=${counts.done}  skip=${counts.skip}`,
  );
}

main();
