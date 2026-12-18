// Journals RAG — minimal RFC-4180 CSV parser (dependency-free).
//
// Handles quoted fields, embedded commas/newlines, and escaped quotes ("").
// Returns an array of string[] rows.
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const s = text.replace(/^﻿/, ''); // strip leading BOM

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQuotes) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      // ignore; handled by \n
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  // trailing field / row (file may not end with newline)
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

module.exports = { parseCsv };
