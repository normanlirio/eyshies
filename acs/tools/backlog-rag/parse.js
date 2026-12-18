// Backlog RAG — parser.
//
// Turns TEST_BACKLOG.md into flat retrieval records, one per checklist item:
//   ## Section
//   ### Subsection            (optional)
//   - [x] description         -> { status: 'done', category: 'Section > Subsection', ... }
//
// Checkbox marks map to status: [x] done · [-] skip · [ ] todo.
// Lines that aren't checklist items (headings, --- rules, prose notes) are
// ignored. Items that appear before the first "## Section" (the legend at the
// top of the file) are skipped so they don't pollute the index.

const STATUS = { x: 'done', '-': 'skip', ' ': 'todo' };

function parse(md) {
  const records = [];
  let section = '';
  let subsection = '';

  md.split(/\r?\n/).forEach((line, i) => {
    // "### Subsection" — check before "## Section" so the longer prefix wins.
    const h3 = line.match(/^###\s+(.*\S)\s*$/);
    if (h3) {
      subsection = h3[1];
      return;
    }
    const h2 = line.match(/^##\s+(.*\S)\s*$/);
    if (h2) {
      section = h2[1];
      subsection = '';
      return;
    }
    const item = line.match(/^\s*-\s*\[([ x-])\]\s+(.*\S)\s*$/);
    if (item && section) {
      const status = STATUS[item[1]] || 'todo';
      const description = item[2];
      const category = subsection ? `${section} > ${subsection}` : section;
      records.push({
        id: `bl-${i + 1}`,
        line: i + 1, // 1-based line in TEST_BACKLOG.md, for jump-to
        status,
        category,
        description,
        // What BM25 indexes: category gives context, description carries the terms.
        text: `${category} ${description}`,
      });
    }
  });

  return records;
}

module.exports = { parse, STATUS };
