// Journals RAG — retriever.
//
// The default retriever is a dependency-free BM25 lexical index over the
// rendered requirement text. It works today with zero API keys and is the
// "retrieval" half of RAG.
//
// ── Extension seam (decide-later embedding stack) ────────────────────────────
// The index JSON carries `mode: 'lexical'`. To add semantic vector retrieval
// later without reworking the CLI:
//   1. Add an embedder (Voyage is Anthropic's recommended pairing with Claude;
//      OpenAI text-embedding-3 also works) that maps record.text -> vector.
//   2. Write a sibling index with `mode: 'vector'` (one vector per record).
//   3. Add a VectorRetriever with the same search(index, query, opts) shape and
//      have query.js pick by index mode.
// The generation half (feed retrieved records to Claude for a grounded answer)
// then calls client.messages.create with claude-opus-4-8 — see README.
// ─────────────────────────────────────────────────────────────────────────────

const STOPWORDS = new Set(
  ('a an and are as at be but by for from has have if in into is it its of on or ' +
    'that the their this to was were what which will with does do how when where ' +
    'per required require need needs use used using these those there here')
    .split(' '),
);

// Light domain synonym expansion so natural queries hit the source vocabulary.
const SYNONYMS = {
  coi: ['conflict', 'interest'],
  doi: ['fid', 'publication'],
  cif: ['cif', 'crystallographic'],
  oa: ['open', 'access'],
  reviewer: ['reviewer', 'reviewers'],
  reviewers: ['reviewer', 'reviewers'],
  editor: ['editor', 'editors'],
  editors: ['editor', 'editors'],
  funding: ['funding', 'funders'],
  funder: ['funding', 'funders'],
  funders: ['funding', 'funders'],
};

function tokenize(text) {
  const raw = String(text)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .split(/[^a-z0-9]+/)
    .filter((t) => t && t.length > 1 && !STOPWORDS.has(t));
  const out = [];
  for (const t of raw) {
    if (SYNONYMS[t]) out.push(...SYNONYMS[t]);
    else out.push(t);
  }
  return out;
}

// Build a BM25 index over records.
function buildIndex(records) {
  const docs = records.map((r) => ({
    id: r.id,
    journal: r.journal,
    manuscriptType: r.manuscriptType,
    tokens: tokenize(r.text),
  }));
  const N = docs.length;
  const df = new Map();
  let totalLen = 0;
  for (const d of docs) {
    totalLen += d.tokens.length;
    for (const term of new Set(d.tokens)) df.set(term, (df.get(term) || 0) + 1);
  }
  const idf = {};
  for (const [term, freq] of df) {
    idf[term] = Math.log(1 + (N - freq + 0.5) / (freq + 0.5));
  }
  const postings = docs.map((d) => {
    const tf = {};
    for (const t of d.tokens) tf[t] = (tf[t] || 0) + 1;
    return {
      id: d.id,
      journal: d.journal,
      manuscriptType: d.manuscriptType,
      len: d.tokens.length,
      tf,
    };
  });
  return {
    mode: 'lexical',
    algorithm: 'bm25',
    builtAt: new Date().toISOString(),
    docCount: N,
    avgDocLen: N ? totalLen / N : 0,
    idf,
    postings,
  };
}

// BM25 scoring over a prebuilt index. opts: { journal, manuscriptType, k }.
function search(index, query, opts = {}) {
  const { journal, manuscriptType, k = 5 } = opts;
  const k1 = 1.5;
  const b = 0.75;
  const qTerms = tokenize(query);
  const scores = [];
  for (const p of index.postings) {
    if (journal && p.journal !== journal) continue;
    if (
      manuscriptType &&
      !p.manuscriptType.toLowerCase().includes(manuscriptType.toLowerCase())
    ) {
      continue;
    }
    let score = 0;
    for (const term of qTerms) {
      const f = p.tf[term];
      if (!f) continue;
      const idf = index.idf[term] || 0;
      const denom = f + k1 * (1 - b + b * (p.len / (index.avgDocLen || 1)));
      score += idf * ((f * (k1 + 1)) / denom);
    }
    if (score > 0) scores.push({ id: p.id, score });
  }
  scores.sort((a, b2) => b2.score - a.score);
  return scores.slice(0, k);
}

module.exports = { buildIndex, search, tokenize };
