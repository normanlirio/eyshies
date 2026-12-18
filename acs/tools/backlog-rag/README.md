# backlog-rag

Retrieval over `acs/TEST_BACKLOG.md` — ask a plain-language question and get the
most relevant backlog items back, grounded in the file (with line numbers), so
you don't have to eyeball all 200 lines to find what's left to automate.

This is the same shape as [`journals-rag`](../journals-rag): a dependency-free
**BM25 lexical index** (it reuses that tool's `retriever.js`). It's the
**retrieval** half of RAG — the "generation" (turning the hits into an answer)
is done by whoever reads the output, e.g. Claude in `implement-backlog-test`.

## Use

```bash
# 1. Build the index (once, and after TEST_BACKLOG.md changes)
node tools/backlog-rag/ingest.js

# 2. Query it
node tools/backlog-rag/query.js "author affiliation cases" --status todo
node tools/backlog-rag/query.js "north korea sanctions block" --k 3
node tools/backlog-rag/query.js --status todo --k 100   # just list everything left
```

### query.js options

| Flag | Meaning |
|------|---------|
| `--status <todo\|done\|skip>` | keep only items with this checkbox status (`[ ]` / `[x]` / `[-]`) |
| `--k <n>` | number of results (default 5) |
| `--json` | raw JSON instead of formatted text |

With no `"question"`, it lists items in file order — pair with `--status todo`
to see the full to-automate list.

## Files

- `parse.js` — TEST_BACKLOG.md → flat records `{ id, line, status, category, description, text }`
- `ingest.js` — parse + build the index into `./data`
- `query.js` — retrieve + status-filter + print
- `data/` — generated (`backlog.json`, `index.json`); rebuilt by `ingest.js`

## Going full RAG (later)

Two optional upgrades, same as the journals-rag seam:

1. **Semantic retrieval** — swap BM25 for embeddings so paraphrased questions
   match (see the extension note in `journals-rag/retriever.js`).
2. **Automated generation** — feed the retrieved items to Claude
   (`client.messages.create`, `claude-opus-4-8`) to emit the answer directly
   instead of printing rows.
