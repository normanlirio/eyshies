# journals-rag

Retrieval over the **2025 Journals** requirements table (the ACS submission-requirements
matrix from Confluence, exported as `2025 Journals.csv`). Ask a natural-language question
and get back the requirement rows that answer it — grounded in the source, per journal ×
submission-group × manuscript-type.

Scoped to the journals under test: **batch 0** (`AM ES JA JF JO OL SE`) and **batch A**
(`EA` = ACS ES&T Air). Every other journal in the export (e.g. ACS Omega) is skipped.

Dependency-free — plain Node, no build step, no packages. Runs against the repo's Node 22.

## Layout

```
tools/journals-rag/
├── 2025 Journals.csv   source export (replace to refresh)
├── scope.js            in-scope journals + title→code mapping
├── csv.js              minimal RFC-4180 CSV parser
├── parse.js            CSV → structured, scoped records
├── retriever.js        BM25 lexical index + search
├── ingest.js           build the index  → data/
├── query.js            query the index (CLI)
└── data/               generated: journals.json + index.json
```

## Usage

```bash
# 1. Build the index (re-run whenever 2025 Journals.csv changes)
node tools/journals-rag/ingest.js

# 2. Ask questions
node tools/journals-rag/query.js "is ORCID required for the submitting author" --journal OL --type communication
node tools/journals-rag/query.js "which file designations are accepted for review articles" --type review
node tools/journals-rag/query.js "do editorials need a data availability statement" --k 3
```

Query flags:

| Flag | Meaning |
|---|---|
| `--journal <SHORT>` | restrict to one journal (`AM ES JA JF JO OL SE EA`) |
| `--type <substr>` | restrict to manuscript types containing `<substr>` (case-insensitive) |
| `--k <n>` | number of results (default 5) |
| `--json` | raw JSON output (full records) instead of formatted text |

> Manuscript-type names are journal-specific — e.g. Organic Letters has no "Article",
> its research type is **Communication**. Run a query without `--type` first, or check
> `data/journals.json`, to see a journal's real type names.

## Known coverage gap: ACS ES&T Air (EA)

`ingest.js` prints a coverage report. **ES&T Air is not in the current export** — it doesn't
appear anywhere in `2025 Journals.csv`, so it shows `0 rows ⚠️ NOT in export`. To cover it,
add its rows to the CSV (or a second CSV) and re-run ingest; the scope entry is already wired.

## Refreshing the source

The canonical source is the Confluence "2025 Journals" database
(`https://acsit.atlassian.net/wiki/spaces/POLARIS/database/1084063747`). It requires an
Atlassian login + OTP, so export it to CSV manually, drop it in as `2025 Journals.csv`
(or pass `--csv <path>`), and re-run `ingest.js`.

## What "RAG" means here, and the decide-later stack

This tool is the **retrieval** half: a BM25 lexical index that runs today with zero API keys.
It's deliberately stack-agnostic so the embedding/generation layer can be chosen later without
reworking anything (`index.json` carries `mode: 'lexical'`):

- **Semantic vector retrieval** — add an embedder (Voyage is Anthropic's recommended pairing
  with Claude; OpenAI `text-embedding-3` also works), write a sibling index with `mode: 'vector'`,
  and add a `VectorRetriever` with the same `search(index, query, opts)` shape. `query.js`
  branches on index mode. See the extension-seam comment in `retriever.js`.
- **Grounded generation (the "G")** — feed the retrieved rows to Claude
  (`client.messages.create`, model `claude-opus-4-8`) as context and have it answer in prose /
  cite the exact journal + manuscript type. The retriever already returns clean, structured
  records ready to drop into a prompt.
