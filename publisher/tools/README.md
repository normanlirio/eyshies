# Billing Report Audit — standalone tool (COL-434)

A zero-install way to run the billing-report data checks — no clone, no `npm install`, no Playwright.

## For reviewers / developers

1. Get **`billing-report-audit.html`** (share the single file — repo, shared drive, or email).
2. Open it in any browser (double-click). It works **offline**.
3. Drag the Billing Report `.xlsx` onto the page (or click to choose).
4. Review the flagged rows: **Summary by rule**, a filterable **Discrepancies** table (filter by severity / search), and **⬇ Download annotated Excel** (the full report with `Audit Issue? / Audit Rules / Audit Details` columns added).

🔒 The report is processed **entirely in your browser — nothing is uploaded**. Safe for the PII in the report.

Errors = confirmed-shape issues to action; warnings = review candidates (some blanks/flags are legitimate). This mirrors the automated audit exactly (verified against `src/utils/billingReportAudit.ts`).

## For maintainers

- **`billingAuditRules.js`** — the single source of truth for the rules (also used by the Playwright audit's logic). Pure JS, no deps.
- **`billing-report-audit.template.html`** — the UI shell (placeholders for SheetJS + the rules).
- **`build-billing-html.cjs`** — inlines SheetJS + the rules into the template.

After changing a rule (keep it in sync with `src/utils/billingReportAudit.ts`), rebuild the single file:

```
node tools/build-billing-html.cjs
```

This regenerates the self-contained `billing-report-audit.html` (~650 KB, SheetJS inlined).
