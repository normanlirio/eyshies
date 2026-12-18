/*
 * billingAuditRules.js — the COL-434 billing-report data rules as plain JS.
 *
 * Single source of truth used by BOTH:
 *   - the standalone browser tool (tools/billing-report-audit.html), and
 *   - a Node validation check (tools/validate-billing-rules.cjs).
 * Mirrors src/utils/billingReportAudit.ts exactly. Pure functions over row objects — no deps.
 */
(function (global) {
  'use strict';

  var MONEY_TOL = 0.01;
  var CROSSREF_WINDOW_DAYS = 120;

  var COL = {
    manuscriptId: 'Manuscript Id',
    journal: 'Journal Name',
    orderNumber: 'Order Number',
    invoiceNumber: 'Invoice Number',
    currency: 'Order Currency',
    apc: 'Original Article Processing Charge',
    discountAmount: 'Discount Amount',
    vat: 'Order Vat',
    orderTotal: 'Order Total',
    stripeFee: 'Stripe Fee',
    paymentCharge: 'Payment Charge',
    totalInAccount: 'Total In Account',
    paymentStatus: 'Payment Status',
    agreementName: 'Agreement Discount Name',
    discountPct: 'Discount Percentage',
    discountDesc: 'Discount Description',
    discountCode: 'Discount Code',
    authorCountry: 'Author Country',
    billingCountry: 'Billing Country',
    publishedDate: 'Published Date',
    dateAccepted: 'Datemanuscript Accepted',
    creditMemo: 'Credit Memo No.',
    vatChargeType: 'Order Vat Charge Type',
    customerTaxId: 'Customer Tax Id',
    licenseSigned: 'License Signed',
    account: 'Account No.',
  };

  // The Thieme export has renamed some columns over time; fill canonical from an alias.
  var COLUMN_ALIASES = {
    'Order Vat': ['Invoice Vat'],
    'Order Total': ['Invoice Total'],
    'Agreement Discount Name': ['Agreement Name'],
  };

  function normalizeColumns(rows) {
    rows.forEach(function (row) {
      Object.keys(COLUMN_ALIASES).forEach(function (canonical) {
        if (row[canonical] != null && row[canonical] !== '') return;
        var aliases = COLUMN_ALIASES[canonical];
        for (var i = 0; i < aliases.length; i++) {
          if (row[aliases[i]] != null && row[aliases[i]] !== '') { row[canonical] = row[aliases[i]]; break; }
        }
      });
    });
  }

  function num(v) {
    if (v === '' || v == null) return null;
    var x = Number(String(v).replace(/,/g, ''));
    return isNaN(x) ? null : x;
  }
  function pct(v) {
    if (v == null || v === '') return null;
    var m = String(v).match(/-?[\d.]+/);
    return m ? Number(m[0]) / 100 : null;
  }
  function str(v) { return v == null ? '' : String(v).trim(); }
  function round(n) { return Math.round(n * 100) / 100; }
  function approxEq(a, b, tol) { return Math.abs(a - b) <= (tol == null ? MONEY_TOL : tol); }
  // Equal to within `tolCents` cents — integer-cents based, so a legitimate 1-cent rounding
  // difference is tolerated and there's no floating-point drift (2882.78 − 2882.77 = 0.0100…2).
  function withinCents(a, b, tolCents) { return Math.abs(Math.round(a * 100) - Math.round(b * 100)) <= (tolCents == null ? 1 : tolCents); }
  function isRefund(row) { return /refund/i.test(str(row[COL.paymentStatus])); }

  // Excel serial (or date string) → JS Date.
  function parseExcelDate(raw) {
    if (raw instanceof Date) return raw;
    if (typeof raw === 'number') return new Date(Math.round((raw - 25569) * 86400 * 1000));
    if (typeof raw === 'string' && raw.trim()) { var d = new Date(raw); return isNaN(d.getTime()) ? null : d; }
    return null;
  }

  // ── Rule checks (mirror billingReportAudit.ts) ────────────────────────

  function checkTotals(row) {
    var apc = num(row[COL.apc]), disc = num(row[COL.discountAmount]), vat = num(row[COL.vat]), tot = num(row[COL.orderTotal]);
    if (apc == null || disc == null || vat == null || tot == null) return null;
    var expected = apc - disc + vat;
    if (approxEq(expected, tot)) return null;
    return { rule: 'COL-432a', ticket: 'COL-432', severity: 'error',
      message: 'Totals mismatch: APC(' + apc + ') − Discount(' + disc + ') + VAT(' + vat + ') = ' + round(expected) + ' ≠ Order Total(' + tot + ')' };
  }

  function checkAccount(row) {
    var status = str(row[COL.paymentStatus]).toLowerCase();
    var acct = num(row[COL.totalInAccount]);
    if (acct == null) return null;
    if (str(row[COL.account]).toLowerCase() === 'payments made directly to thieme') {
      var inv = num(row[COL.orderTotal]);
      var problems = [];
      if (!approxEq(acct, 0)) problems.push('Total in Account should be 0 (paid directly to Thieme) but is ' + acct);
      if (inv == null || inv <= 0) problems.push('Invoice Total should have a value but is ' + (inv == null ? 'blank' : inv));
      if (!problems.length) return null;
      return { rule: 'COL-432b', ticket: 'COL-432', severity: 'error', message: 'Direct-to-Thieme row: ' + problems.join('; ') };
    }
    if (status === 'paid') {
      var tot = num(row[COL.orderTotal]), stripe = num(row[COL.stripeFee]) || 0, pay = num(row[COL.paymentCharge]) || 0;
      if (tot == null) return null;
      var exp = tot - stripe - pay;
      if (withinCents(exp, acct)) return null; // tolerate a 1-cent rounding difference
      return { rule: 'COL-432b', ticket: 'COL-432', severity: 'error',
        message: 'Paid row: Total in Account(' + acct + ') ≠ Order Total(' + tot + ') − Stripe Fee(' + stripe + ') − Payment Charge(' + pay + ') = ' + round(exp) };
    }
    if (status === 'payment pending' || status === 'cancelled') {
      if (approxEq(acct, 0)) return null;
      return { rule: 'COL-432b', ticket: 'COL-432', severity: 'error',
        message: str(row[COL.paymentStatus]) + ' row should have Total in Account = 0, but has ' + acct };
    }
    return null;
  }

  function checkDuplicateDiscount(row) {
    var agreement = str(row[COL.agreementName]);
    var code = str(row[COL.discountCode]);
    var hasAgreement = agreement !== '' && !/^no agreement$/i.test(agreement);
    if (hasAgreement && code !== '') {
      return { rule: 'COL-410', ticket: 'COL-410', severity: 'error',
        message: 'Two discounts on one row: Agreement "' + agreement + '" AND Discount Code "' + code + '" — only the single applied discount should show' };
    }
    return null;
  }

  function checkDiscountAmount(row) {
    var apc = num(row[COL.apc]), disc = num(row[COL.discountAmount]), p = pct(row[COL.discountPct]);
    if (apc == null || disc == null || p == null) return null;
    if (apc <= 0 && disc === 0) return null;
    var expected = apc * p;
    var tol = Math.max(MONEY_TOL, Math.abs(apc) * 0.0001);
    if (approxEq(expected, disc, tol)) return null;
    return { rule: 'COL-428', ticket: 'COL-428', severity: 'error',
      message: 'Discount Amount(' + disc + ') ≠ Original APC(' + apc + ') × ' + str(row[COL.discountPct]) + ' = ' + round(expected) };
  }

  function checkDiscountExceedsApc(row) {
    var apc = num(row[COL.apc]), disc = num(row[COL.discountAmount]);
    if (apc == null || disc == null) return null;
    if (apc < 0) return null; // credit note (negative price) — the "discount ≤ price" invariant doesn't apply
    if (disc <= apc + MONEY_TOL) return null;
    return { rule: 'COL-139', ticket: 'COL-139', severity: 'error',
      message: 'Discount Amount(' + disc + ') exceeds Original APC(' + apc + ') by ' + round(disc - apc) + ' — a discount cannot be larger than the price' };
  }

  // COL-432c: a 100% discount (Discount Amount = Original APC) must zero VAT and Order Total.
  // Systematic bug: VAT is computed on the FULL (pre-discount) APC, leaving a negative total.
  function checkFullDiscountResidualVat(row) {
    var apc = num(row[COL.apc]), disc = num(row[COL.discountAmount]), vat = num(row[COL.vat]), tot = num(row[COL.orderTotal]);
    if (apc == null || disc == null || tot == null) return null;
    if (apc <= 0) return null;
    if (!withinCents(disc, apc)) return null; // not a 100% discount → rule doesn't apply
    if (withinCents(tot, 0)) return null;       // correctly zeroed → fine
    return { rule: 'COL-432c', ticket: 'COL-432', severity: 'error',
      message: '100% discount but non-zero total: APC(' + apc + ') fully discounted, yet VAT(' + (vat == null ? 'n/a' : vat) + ') was left on the full APC → Order Total(' + tot + '); should be 0' };
  }

  function checkMissingAuthorCountry(row) {
    var authorCountry = str(row[COL.authorCountry]);
    var billingCountry = str(row[COL.billingCountry]);
    if (authorCountry !== '') return null;
    if (billingCountry === '') return null;
    return { rule: 'COL-186', ticket: 'COL-186', severity: 'warning',
      message: 'Author Country is blank but Billing Country is "' + billingCountry + '" — possible lost country (known import gap); verify against source (ScholarOne) metadata' };
  }

  function checkMissingPublishedDate(row) {
    if (str(row[COL.publishedDate]) !== '') return null;
    var accepted = parseExcelDate(row[COL.dateAccepted]);
    if (!accepted) return null;
    var days = Math.floor((Date.now() - accepted.getTime()) / 86400000);
    if (days <= CROSSREF_WINDOW_DAYS) return null;
    return { rule: 'COL-62', ticket: 'COL-62', severity: 'warning',
      message: 'Published Date is blank though the article was accepted ' + days + ' days ago (past the ' + CROSSREF_WINDOW_DAYS + '-day CrossRef window) — verify publication status / CrossRef' };
  }

  function checkReverseChargeTaxId(row) {
    if (!/reverse[_ ]?charge/i.test(str(row[COL.vatChargeType]))) return null;
    if (str(row[COL.customerTaxId]) !== '') return null;
    return { rule: 'COL-102', ticket: 'COL-102', severity: 'error',
      message: 'VAT type is reverse_charge but Customer Tax Id is blank — reverse charge requires a valid customer VAT ID (or the ID is not being displayed)' };
  }

  function checkRefundConsistency(row) {
    var tot = num(row[COL.orderTotal]);
    var memo = str(row[COL.creditMemo]);
    var problems = [];
    if (tot != null && tot >= 0) problems.push('Order Total is ' + tot + ' (a refund should be negative)');
    if (memo === '') problems.push('missing Credit Memo No.');
    if (!problems.length) return null;
    return { rule: 'DND-292', ticket: 'DND-292', severity: 'warning', message: 'Refund row looks malformed: ' + problems.join('; ') };
  }

  function journalLicenseKey(row) { return str(row[COL.journal]).toLowerCase() + '|' + str(row[COL.licenseSigned]).toLowerCase(); }

  function buildPriceIndex(rows) {
    var idx = {};
    rows.forEach(function (r) {
      var cur = str(r[COL.currency]).toUpperCase();
      if (!cur) return;
      var apc = num(r[COL.apc]);
      if (apc == null || apc <= 0) return;
      var key = journalLicenseKey(r);
      (idx[key] = idx[key] || {});
      (idx[key][cur] = idx[key][cur] || {});
      idx[key][cur][apc] = true;
    });
    return idx;
  }

  function makeCurrencyCheck(index) {
    return function (row) {
      var cur = str(row[COL.currency]).toUpperCase();
      if (cur === '' || cur === 'USD') return null;
      var apc = num(row[COL.apc]);
      if (apc == null || apc <= 0) return null;
      var byCur = index[journalLicenseKey(row)];
      var usd = byCur && byCur.USD, curSet = byCur && byCur[cur];
      if (!usd || !curSet) return null;
      var hasDistinct = Object.keys(curSet).some(function (v) { return !usd[v]; });
      if (!hasDistinct || !usd[apc]) return null;
      return { rule: 'DND-418', ticket: 'DND-418', severity: 'warning',
        message: 'Order currency is ' + cur + ' but Original APC (' + apc + ') matches the USD price for this journal/license (which prices ' + cur + ' differently) — likely showing the USD amount instead of the ' + cur + ' price' };
    };
  }

  var NORMAL_CHECKS = [checkTotals, checkAccount, checkDuplicateDiscount, checkDiscountAmount, checkDiscountExceedsApc, checkFullDiscountResidualVat, checkMissingAuthorCountry, checkMissingPublishedDate, checkReverseChargeTaxId];
  var REFUND_CHECKS = [checkRefundConsistency];

  var RULES = [
    { id: 'COL-432a', ticket: 'COL-432', severity: 'error', checks: 'Original APC − Discount Amount + VAT = Order Total', why: 'Reported "numbers not adding up". The goods/tax arithmetic on each row must balance to the Order Total.', notes: 'Some flagged rows are legitimate manual invoice amendments — each needs a human eye.' },
    { id: 'COL-432b', ticket: 'COL-432', severity: 'error', checks: 'Direct-to-Thieme ⇒ account 0 + invoice > 0; Paid ⇒ account = Order Total − Stripe − Payment Charge; Pending/Cancelled ⇒ 0', why: 'Reported "Paid but 0 in Account" and "Pending showing account values". Money booked must reconcile per payment status.', notes: 'Confirmed with Romy. A 1-cent rounding difference is tolerated (integer-cents comparison).' },
    { id: 'COL-432c', ticket: 'COL-432', severity: 'error', checks: 'A 100% discount (Discount Amount = Original APC) ⇒ VAT and Order Total must both be 0', why: 'A 100% discount zeroes the APC but VAT is still computed at 19% of the FULL (pre-discount) APC, leaving a negative Order Total (systematic; e.g. VCOTOpen-25-09-0012.R2: APC 2155, VAT −409.45, total −409.45). Invoice shows $0 but platform/report show a negative amount.', notes: 'Precise: fully-waived invoices (VAT 0 / total 0) are not flagged, and real refunds keep a positive APC so never trigger. Not caught by the totals rule (the negative total is internally consistent) nor a card-vs-invoice comparison (all sources show the same negative value).' },
    { id: 'COL-410', ticket: 'COL-410', severity: 'error', checks: 'A row must NOT carry both an Agreement Discount Name and a Discount Code', why: 'Only one discount can apply/show per manuscript. Two on one row is an error (the IAORL/HINARI cases).', notes: 'Whether a discount was eligible cannot be verified from the report.' },
    { id: 'COL-428', ticket: 'COL-428', severity: 'error', checks: 'Discount Amount = Original APC × Discount % (rounding-tolerant)', why: 'Reported wrong "Amount Discounted" (e.g. 100% waiver showing a 50% HINARI amount).', notes: 'A wrong-but-internally-consistent discount cannot be caught from the report alone.' },
    { id: 'COL-139', ticket: 'COL-139', severity: 'error', checks: 'Discount Amount ≤ Original APC (positive-price rows only)', why: 'Regression guard — a discount can never exceed the price (fixed price-date bug).', notes: 'Credit notes (negative Original APC) are skipped — the invariant does not apply to them.' },
    { id: 'COL-186', ticket: 'COL-186', severity: 'warning', checks: 'Author Country blank while Billing Country is present', why: 'Possible lost country from a failed institution lookup during import.', notes: 'WARNING — a blank can be legitimate; true source is ScholarOne, not this report.' },
    { id: 'COL-62', ticket: 'COL-62', severity: 'warning', checks: 'Published Date blank for an article accepted > 120 days ago', why: 'CrossRef pub-date lookup only looks back 120 days; late DOIs missed the window.', notes: 'WARNING — blank is legitimate for unpublished articles; true source is CrossRef.' },
    { id: 'COL-102', ticket: 'COL-102', severity: 'error', checks: 'reverse_charge VAT ⇒ Customer Tax Id present', why: 'Reverse charge is only valid with a customer VAT ID (was hidden by reading the wrong field).', notes: 'Fixed; kept as a regression guard.' },
    { id: 'DND-292', ticket: 'DND-292', severity: 'warning', checks: 'Refund rows present (metric) + well-formed (negative total + Credit Memo No.)', why: 'Refunds were excluded; they must be included as they document CH→Thieme payouts.', notes: 'Refund rows are excluded from the order/APC + metadata rules (credit-note semantics differ).' },
    { id: 'DND-418', ticket: 'DND-418', severity: 'warning', checks: 'Non-USD APC ≠ USD price for the same journal/license (OFF by default)', why: 'Currency discrepancy — EUR orders once showed the USD amount.', notes: 'OFF by default: the self-contained heuristic is unreliable on noisy data. Enable via the checkbox.' },
  ];

  function runAudit(rowsRaw, opts) {
    opts = opts || {};
    var rows = rowsRaw.map(function (r) { var o = {}; for (var k in r) o[k] = r[k]; return o; });
    normalizeColumns(rows);
    var results = [], byRule = {};
    var normalChecks = NORMAL_CHECKS.slice();
    if (opts.currencyCheck) normalChecks.push(makeCurrencyCheck(buildPriceIndex(rows)));
    rows.forEach(function (row, i) {
      var findings = [];
      var checks = isRefund(row) ? REFUND_CHECKS : normalChecks;
      checks.forEach(function (chk) { var f = chk(row); if (f) { findings.push(f); byRule[f.rule] = (byRule[f.rule] || 0) + 1; } });
      if (findings.length) {
        results.push({ rowIndex: i + 1, manuscriptId: str(row[COL.manuscriptId]), journal: str(row[COL.journal]),
          orderNumber: str(row[COL.orderNumber]), invoiceNumber: str(row[COL.invoiceNumber]),
          currency: str(row[COL.currency]), paymentStatus: str(row[COL.paymentStatus]), findings: findings });
      }
    });
    var metrics = {
      'Blank Author Country (total, incl. legitimate)': rows.filter(function (r) { return str(r[COL.authorCountry]) === ''; }).length,
      'Blank Published Date (total, incl. unpublished)': rows.filter(function (r) { return str(r[COL.publishedDate]) === ''; }).length,
      'Refund rows (must be > 0 — included per DND-292)': rows.filter(isRefund).length,
    };
    return { totalRows: rows.length, rowsWithIssues: results.length, byRule: byRule, metrics: metrics, results: results };
  }

  var api = { runAudit: runAudit, RULES: RULES, COL: COL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.BillingAudit = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
