/*
 * Builds the self-contained tools/billing-report-audit.html by inlining SheetJS + the shared
 * rules (billingAuditRules.js) into the template. Run after changing the rules or template:
 *   node tools/build-billing-html.cjs
 */
const fs = require('fs');
const path = require('path');

const dir = __dirname;
const template = fs.readFileSync(path.join(dir, 'billing-report-audit.template.html'), 'utf8');
const rules = fs.readFileSync(path.join(dir, 'billingAuditRules.js'), 'utf8');

// SheetJS browser build (repo-root node_modules, hoisted).
const sheetjsPath = path.resolve(dir, '..', '..', 'node_modules', 'xlsx', 'dist', 'xlsx.full.min.js');
const sheetjs = fs.readFileSync(sheetjsPath, 'utf8');

const out = template
  .replace('/*__SHEETJS__*/', function () { return sheetjs; })
  .replace('/*__RULES__*/', function () { return rules; });

const outPath = path.join(dir, 'billing-report-audit.html');
fs.writeFileSync(outPath, out, 'utf8');
console.log('Built', outPath, '(' + (out.length / 1024).toFixed(0) + ' KB)');
