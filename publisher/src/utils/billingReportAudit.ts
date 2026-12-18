/**
 * billingReportAudit.ts  (tools — NOT in the CI matrix)
 *
 * Data-integrity audit of the Thieme Billing Report Excel export (COL-434).
 * Pure spreadsheet analysis — no login/prod needed; reads the report dropped in
 * publisher/src/data/files/billing/ (newest .xlsx) and writes a flagged-issues
 * workbook (Summary / Discrepancies / All Rows) + a .json.
 *
 * Rules (confirmed with Romy Beard, 2026-07-07), scoped to the open data tickets:
 *   COL-432a Totals    : Original APC − Discount Amount + VAT == Order Total
 *   COL-432b Account   : Paid ⇒ Total in Account == Order Total − Stripe Fee − Payment Charge
 *                        Payment Pending / Cancelled ⇒ Total in Account == 0
 *   COL-432c 100% disc : Discount Amount == Original APC ⇒ VAT == 0 AND Order Total == 0
 *                        (systematic bug: VAT left on the full APC → negative total).
 *   COL-410  Duplicate : a row must NOT have BOTH an Agreement Discount Name and a
 *                        Discount Code — only one discount can apply/show (error).
 *   COL-428  Discount  : Discount Amount == Original APC × Discount %.
 *
 * ⚠️ COL-428 ceiling: there is NO external source of truth for the intended discount
 * (per Romy — the Billing Report IS the source of truth). So a "wrong discount" is
 * only detectable when it makes the row internally inconsistent (totals or %/amount).
 * A row that is wrong but internally self-consistent cannot be caught from the file alone.
 */

import * as fs from 'fs'
import * as path from 'path'
import { readExcelFile, upsertExcelSheet, parseExcelDate } from './excelUtils'
import { dataFilesDir } from './paths'

const MONEY_TOL = 0.01

/** Column headers in the billing report (letters: AQ/AR/AS/AT/AV/AW, BA..BD). */
const COL = {
  manuscriptId: 'Manuscript Id',
  journal: 'Journal Name',
  orderNumber: 'Order Number',
  invoiceNumber: 'Invoice Number',
  currency: 'Order Currency',
  apc: 'Original Article Processing Charge', // AQ
  discountAmount: 'Discount Amount',          // AR
  vat: 'Order Vat',                            // AS
  orderTotal: 'Order Total',                   // AT
  stripeFee: 'Stripe Fee',
  paymentCharge: 'Payment Charge',             // AV
  totalInAccount: 'Total In Account',          // AW
  paymentStatus: 'Payment Status',
  agreementName: 'Agreement Discount Name',    // BA
  discountPct: 'Discount Percentage',          // BB
  discountDesc: 'Discount Description',        // BC
  discountCode: 'Discount Code',               // BD
  authorCountry: 'Author Country',
  billingCountry: 'Billing Country',
  publishedDate: 'Published Date',
  dateAccepted: 'Datemanuscript Accepted',
  creditMemo: 'Credit Memo No.',
  vatChargeType: 'Order Vat Charge Type',
  customerTaxId: 'Customer Tax Id',
  licenseSigned: 'License Signed',
  account: 'Account No.',
} as const

/**
 * The Thieme export has renamed some columns over time (e.g. `Order Vat` → `Invoice Vat`).
 * Map each canonical name the rules use to the alternative header(s) seen in other exports,
 * so the audit works regardless of which version of the report is provided.
 */
const COLUMN_ALIASES: Record<string, string[]> = {
  'Order Vat': ['Invoice Vat'],
  'Order Total': ['Invoice Total'],
  'Agreement Discount Name': ['Agreement Name'],
}

/** Fill each canonical column from an alias when the canonical header is absent/blank. */
function normalizeColumns(rows: any[]): void {
  for (const row of rows) {
    for (const [canonical, aliases] of Object.entries(COLUMN_ALIASES)) {
      if (row[canonical] != null && row[canonical] !== '') continue
      for (const alias of aliases) {
        if (row[alias] != null && row[alias] !== '') { row[canonical] = row[alias]; break }
      }
    }
  }
}

/** CrossRef pub-date lookup only looks back this many days (per COL-62) — so an article
 *  accepted longer ago than this with no published date is the suspicious "missed the window" case. */
const CROSSREF_WINDOW_DAYS = 120

export interface Finding {
  rule: string       // e.g. 'COL-432a'
  ticket: string
  severity: 'error' | 'warning'
  message: string
}

export interface RowResult {
  rowIndex: number   // 1-based data row (matches spreadsheet minus header)
  manuscriptId: string
  journal: string
  orderNumber: string
  invoiceNumber: string
  currency: string
  paymentStatus: string
  findings: Finding[]
}

const num = (v: any): number | null => {
  if (v === '' || v == null) return null
  const x = Number(String(v).replace(/,/g, ''))
  return isNaN(x) ? null : x
}

const pct = (v: any): number | null => {
  if (v == null || v === '') return null
  const m = String(v).match(/-?[\d.]+/)
  return m ? Number(m[0]) / 100 : null
}

const str = (v: any): string => (v == null ? '' : String(v).trim())

/** A refund/credit-note row (Payment Status = Refund). These use credit-note semantics
 *  (negative Order Total, original APC retained), so the normal order/APC rules don't apply. */
const isRefund = (row: any): boolean => /refund/i.test(str(row[COL.paymentStatus]))

const approxEq = (a: number, b: number, tol = MONEY_TOL) => Math.abs(a - b) <= tol

/** True when two money values are equal to within `tolCents` cents. Integer-cents based, so a
 *  legitimate 1-cent rounding difference (e.g. 2882.78 vs 2882.77) is tolerated and there's no
 *  floating-point drift (2882.78 − 2882.77 = 0.0100000…2, which spuriously exceeds a 0.01 tol). */
const withinCents = (a: number, b: number, tolCents = 1) => Math.abs(Math.round(a * 100) - Math.round(b * 100)) <= tolCents

// ── Individual rule checks ─────────────────────────────────────────────

/** COL-432a: Original APC − Discount Amount + VAT == Order Total. */
export function checkTotals(row: any): Finding | null {
  const apc = num(row[COL.apc]), disc = num(row[COL.discountAmount])
  const vat = num(row[COL.vat]), tot = num(row[COL.orderTotal])
  if (apc == null || disc == null || vat == null || tot == null) return null
  const expected = apc - disc + vat
  if (approxEq(expected, tot)) return null
  return {
    rule: 'COL-432a', ticket: 'COL-432', severity: 'error',
    message: `Totals mismatch: APC(${apc}) − Discount(${disc}) + VAT(${vat}) = ${round(expected)} ≠ Order Total(${tot})`,
  }
}

/**
 * COL-432b: money into account.
 *   Account "Payments Made Directly to Thieme" ⇒ Total in Account == 0 AND Invoice Total > 0
 *     (publisher received the payment directly, so nothing lands in CH's account, but the
 *      invoice still has a value — per Romy).
 *   Paid                        ⇒ Total in Account == Order Total − Stripe Fee − Payment Charge
 *   Payment Pending / Cancelled ⇒ Total in Account == 0
 */
export function checkAccount(row: any): Finding | null {
  const status = str(row[COL.paymentStatus]).toLowerCase()
  const acct = num(row[COL.totalInAccount])
  if (acct == null) return null

  // Payments made directly to the publisher: CH account total is 0, invoice keeps its value.
  // Checked first, since these rows are usually Paid and would otherwise trip the Paid branch.
  if (str(row[COL.account]).toLowerCase() === 'payments made directly to thieme') {
    const inv = num(row[COL.orderTotal]) // Invoice/Order Total (aliased)
    const problems: string[] = []
    if (!approxEq(acct, 0)) problems.push(`Total in Account should be 0 (paid directly to Thieme) but is ${acct}`)
    if (inv == null || inv <= 0) problems.push(`Invoice Total should have a value but is ${inv == null ? 'blank' : inv}`)
    if (!problems.length) return null
    return { rule: 'COL-432b', ticket: 'COL-432', severity: 'error', message: `Direct-to-Thieme row: ${problems.join('; ')}` }
  }

  if (status === 'paid') {
    const tot = num(row[COL.orderTotal]), stripe = num(row[COL.stripeFee]) ?? 0, pay = num(row[COL.paymentCharge]) ?? 0
    if (tot == null) return null
    const expected = tot - stripe - pay
    if (withinCents(expected, acct)) return null // tolerate a 1-cent rounding difference
    return {
      rule: 'COL-432b', ticket: 'COL-432', severity: 'error',
      message: `Paid row: Total in Account(${acct}) ≠ Order Total(${tot}) − Stripe Fee(${stripe}) − Payment Charge(${pay}) = ${round(expected)}`,
    }
  }

  if (status === 'payment pending' || status === 'cancelled') {
    if (approxEq(acct, 0)) return null
    return {
      rule: 'COL-432b', ticket: 'COL-432', severity: 'error',
      message: `${str(row[COL.paymentStatus])} row should have Total in Account = 0, but has ${acct}`,
    }
  }
  return null
}

/** COL-410: a row must not carry both an agreement discount and a voucher code. */
export function checkDuplicateDiscount(row: any): Finding | null {
  const agreement = str(row[COL.agreementName])
  const code = str(row[COL.discountCode])
  // "No Agreement" is the empty sentinel, not a real agreement.
  const hasAgreement = agreement !== '' && !/^no agreement$/i.test(agreement)
  const hasCode = code !== ''
  if (hasAgreement && hasCode) {
    return {
      rule: 'COL-410', ticket: 'COL-410', severity: 'error',
      message: `Two discounts on one row: Agreement "${agreement}" AND Discount Code "${code}" — only the single applied discount should show`,
    }
  }
  return null
}

/**
 * COL-428: Discount Amount == Original APC × Discount %.
 * The Discount % column is displayed rounded to 2 decimals, so the amount can differ
 * from `APC × displayed%` by up to that rounding granularity (≈ APC × 0.0001). We allow
 * for it — a genuinely wrong discount (e.g. 50% shown when 100% applied) is off by whole
 * percentage points, far beyond this tolerance, so it still trips.
 */
export function checkDiscountAmount(row: any): Finding | null {
  const apc = num(row[COL.apc]), disc = num(row[COL.discountAmount]), p = pct(row[COL.discountPct])
  if (apc == null || disc == null || p == null) return null
  if (apc <= 0 && disc === 0) return null // nothing to charge, nothing to discount
  const expected = apc * p
  const tol = Math.max(MONEY_TOL, Math.abs(apc) * 0.0001)
  if (approxEq(expected, disc, tol)) return null
  return {
    rule: 'COL-428', ticket: 'COL-428', severity: 'error',
    message: `Discount Amount(${disc}) ≠ Original APC(${apc}) × ${str(row[COL.discountPct])} = ${round(expected)}`,
  }
}

/**
 * COL-139 (closed → regression guard): the Discount Amount must never exceed the
 * Original APC. Root cause (fixed): the discount was calculated against TODAY's price
 * while APC used the acceptance-date price — and since journal prices rose 2025→2026,
 * a 2025 article showed a 2026-sized discount that overshot its 2025 APC. The fix made
 * both columns use the acceptance-date price + same currency, so they stay consistent.
 * Example from the ticket: ENDOS-2025-25591.R1 (APC 990, Discount 1100).
 */
export function checkDiscountExceedsApc(row: any): Finding | null {
  const apc = num(row[COL.apc]), disc = num(row[COL.discountAmount])
  if (apc == null || disc == null) return null
  if (apc < 0) return null // credit note (negative price) — the "discount ≤ price" invariant doesn't apply
  if (disc <= apc + MONEY_TOL) return null
  return {
    rule: 'COL-139', ticket: 'COL-139', severity: 'error',
    message: `Discount Amount(${disc}) exceeds Original APC(${apc}) by ${round(disc - apc)} — a discount cannot be larger than the price`,
  }
}

/**
 * COL-432c: a 100% discount must zero the total. When the APC is fully discounted
 * (Discount Amount == Original APC ⇒ net APC 0), VAT and the Order Total must both be 0.
 * The systematic bug (reported by Romy) computes VAT at 19% of the FULL (pre-discount) APC,
 * leaving a negative Order Total (e.g. APC 2155, Disc 2155, VAT −409.45, Total −409.45).
 * Precise by design: a legitimately fully-waived invoice has VAT 0 / Total 0 and is NOT flagged,
 * and a real refund keeps a positive APC (net APC ≠ 0) so it never triggers.
 */
export function checkFullDiscountResidualVat(row: any): Finding | null {
  const apc = num(row[COL.apc]), disc = num(row[COL.discountAmount])
  const vat = num(row[COL.vat]), tot = num(row[COL.orderTotal])
  if (apc == null || disc == null || tot == null) return null
  if (apc <= 0) return null
  if (!withinCents(disc, apc)) return null // not a 100% discount → rule doesn't apply
  if (withinCents(tot, 0)) return null       // correctly zeroed → fine
  return {
    rule: 'COL-432c', ticket: 'COL-432', severity: 'error',
    message: `100% discount but non-zero total: APC(${apc}) fully discounted, yet VAT(${vat ?? 'n/a'}) was left on the full APC → Order Total(${tot}); should be 0`,
  }
}

/**
 * COL-186 (closed → WARNING): Author Country is blank while a country exists elsewhere
 * in the record (Billing Country). This is a *possible* lost-country case — during import,
 * a failed institution lookup sometimes also drops the country that was in the source data.
 * WARNING, not error: a blank can be legitimate (the author submitted no country), and the
 * authoritative source is the ScholarOne manuscript metadata, not this report — so from the
 * report alone we can't confirm wrongly-blank vs legitimately-blank. Root cause is a known
 * import gap tracked separately; the reported examples were fixed manually on 2026-06-02.
 */
export function checkMissingAuthorCountry(row: any): Finding | null {
  const authorCountry = str(row[COL.authorCountry])
  const billingCountry = str(row[COL.billingCountry])
  if (authorCountry !== '') return null       // has a country → fine
  if (billingCountry === '') return null       // blank everywhere → most likely legitimately empty
  return {
    rule: 'COL-186', ticket: 'COL-186', severity: 'warning',
    message: `Author Country is blank but Billing Country is "${billingCountry}" — possible lost country (known import gap); verify against source (ScholarOne) metadata`,
  }
}

/**
 * COL-62 (closed → WARNING): Published Date is blank for an article accepted longer ago
 * than the CrossRef lookup window (120 days) — the likely "missed the window" case, where
 * the DOI was activated late so CH never fetched the pub date. WARNING, not error: a blank
 * is legitimate for articles that simply aren't published yet, and the authoritative pub date
 * lives in CrossRef, not this report. Root cause was a CrossRef sync gap; the reported
 * examples were fixed by a manual re-run. Recent-blank rows are NOT flagged (may just be
 * awaiting publication).
 */
export function checkMissingPublishedDate(row: any): Finding | null {
  if (str(row[COL.publishedDate]) !== '') return null
  const accepted = parseExcelDate(row[COL.dateAccepted])
  if (!accepted) return null
  const days = Math.floor((Date.now() - accepted.getTime()) / 86400000)
  if (days <= CROSSREF_WINDOW_DAYS) return null
  return {
    rule: 'COL-62', ticket: 'COL-62', severity: 'warning',
    message: `Published Date is blank though the article was accepted ${days} days ago (past the ${CROSSREF_WINDOW_DAYS}-day CrossRef window) — verify publication status / CrossRef`,
  }
}

/**
 * DND-292 (closed → feature guard): refunds must be INCLUDED in the report and well-formed.
 * They were previously excluded by the report query; the fix now includes them (they document
 * the CH→Thieme payouts). A refund is a credit note: it should carry a NEGATIVE Order Total and
 * a Credit Memo No. This flags a refund row that doesn't. Regression: if refunds get excluded
 * again, the "Refund rows" Summary metric drops to 0.
 */
export function checkRefundConsistency(row: any): Finding | null {
  const tot = num(row[COL.orderTotal])
  const memo = str(row[COL.creditMemo])
  const problems: string[] = []
  if (tot != null && tot >= 0) problems.push(`Order Total is ${tot} (a refund should be negative)`)
  if (memo === '') problems.push('missing Credit Memo No.')
  if (!problems.length) return null
  return {
    rule: 'DND-292', ticket: 'DND-292', severity: 'warning',
    message: `Refund row looks malformed: ${problems.join('; ')}`,
  }
}

/**
 * COL-102 (closed → regression guard): reverse-charge VAT is only valid when the customer
 * provided a VAT ID, so a `reverse_charge` row MUST carry a Customer Tax Id. Root cause (fixed):
 * when the invoice record was built from the order, the tax ID was read from the wrong field
 * (secondary/delivery instead of primary billing), so provided IDs never displayed — making
 * reverse_charge rows look ID-less (though the charge itself was correct). The report now reads
 * the tax ID directly from the order (verified: SCNOW-00087.R2 shows CHE-299.874.279).
 */
export function checkReverseChargeTaxId(row: any): Finding | null {
  if (!/reverse[_ ]?charge/i.test(str(row[COL.vatChargeType]))) return null
  if (str(row[COL.customerTaxId]) !== '') return null
  return {
    rule: 'COL-102', ticket: 'COL-102', severity: 'error',
    message: 'VAT type is reverse_charge but Customer Tax Id is blank — reverse charge requires a valid customer VAT ID (or the ID is not being displayed)',
  }
}

/** journal|license key for grouping prices. */
const journalLicenseKey = (row: any) => `${str(row[COL.journal]).toLowerCase()}|${str(row[COL.licenseSigned]).toLowerCase()}`

/** Index of Original-APC values seen per journal+license, split by currency — the reference
 *  for the DND-418 currency check (built from the report's own orders, no external data). */
function buildPriceIndex(rows: any[]): Map<string, Map<string, Set<number>>> {
  const idx = new Map<string, Map<string, Set<number>>>()
  for (const r of rows) {
    const cur = str(r[COL.currency]).toUpperCase()
    if (!cur) continue
    const apc = num(r[COL.apc])
    if (apc == null || apc <= 0) continue
    const key = journalLicenseKey(r)
    if (!idx.has(key)) idx.set(key, new Map())
    const byCur = idx.get(key)!
    if (!byCur.has(cur)) byCur.set(cur, new Set())
    byCur.get(cur)!.add(apc)
  }
  return idx
}

/**
 * DND-418 (closed → regression guard): the Original APC must be shown in the ORDER's currency,
 * not the publisher's default (USD). The fixed bug showed EUR orders with the USD amount (e.g.
 * EUR 1155 when the EUR price is 1040). Flags a NON-USD order whose Original APC equals a USD
 * price for the same journal+license — BUT only when that currency has its own distinct pricing
 * for the journal/license (so journals that legitimately price EUR = USD, e.g. Archives of
 * Plastic Surgery at 300/700, are not false-flagged). Built from the report's own orders.
 */
function makeCurrencyCheck(index: Map<string, Map<string, Set<number>>>) {
  return function checkCurrencyMismatch(row: any): Finding | null {
    const cur = str(row[COL.currency]).toUpperCase()
    if (cur === '' || cur === 'USD') return null
    const apc = num(row[COL.apc])
    if (apc == null || apc <= 0) return null
    const byCur = index.get(journalLicenseKey(row))
    const usd = byCur?.get('USD')
    const curSet = byCur?.get(cur)
    if (!usd || !curSet) return null
    // Only flag if this currency prices the journal/license DIFFERENTLY from USD somewhere —
    // otherwise EUR == USD is legitimate and a match means nothing.
    const hasDistinctPricing = [...curSet].some((v) => !usd.has(v))
    if (!hasDistinctPricing || !usd.has(apc)) return null
    return {
      rule: 'DND-418', ticket: 'DND-418', severity: 'warning',
      message: `Order currency is ${cur} but Original APC (${apc}) matches the USD price for this journal/license (which prices ${cur} differently) — likely showing the USD amount instead of the ${cur} price`,
    }
  }
}

// Normal (order) rows get the order/APC rules; refund rows get only the refund check —
// credit-note semantics (negative totals, retained APC) would false-trip the order rules.
// The currency check (DND-418) is appended per-run because it needs the USD price index.
const NORMAL_CHECKS = [checkTotals, checkAccount, checkDuplicateDiscount, checkDiscountAmount, checkDiscountExceedsApc, checkFullDiscountResidualVat, checkMissingAuthorCountry, checkMissingPublishedDate, checkReverseChargeTaxId]
const REFUND_CHECKS = [checkRefundConsistency]

/** Metadata for every rule — single source of truth for the output labels, severity,
 *  the "Rules" sheet, and the rationale doc. */
export interface RuleMeta { id: string; ticket: string; severity: 'error' | 'warning'; checks: string; why: string; notes: string }
export const RULES: RuleMeta[] = [
  { id: 'COL-432a', ticket: 'COL-432', severity: 'error',
    checks: 'Original APC − Discount Amount + VAT = Order Total',
    why: 'Reported "numbers not adding up". The goods/tax arithmetic on each row must balance to the Order Total.',
    notes: 'Some flagged rows are legitimate manual invoice amendments (e.g. EIO-2025-03-3713-OA.R3), not bugs — each needs a human eye.' },
  { id: 'COL-432b', ticket: 'COL-432', severity: 'error',
    checks: 'Account "Payments Made Directly to Thieme" ⇒ Total in Account = 0 AND Invoice Total > 0; Paid ⇒ Total in Account = Order Total − Stripe Fee − Payment Charge; Payment Pending / Cancelled ⇒ 0',
    why: 'Reported "Paid but 0 in Account" and "Pending showing account values". Money booked to the account must reconcile with the order and fees, per payment status.',
    notes: 'Confirmed with Romy. A 1-cent rounding difference is tolerated (integer-cents comparison).' },
  { id: 'COL-432c', ticket: 'COL-432', severity: 'error',
    checks: 'A 100% discount (Discount Amount = Original APC) ⇒ VAT and Order Total must both be 0',
    why: 'Reported by Romy: a 100% discount zeroes the APC but VAT is still computed at 19% of the FULL (pre-discount) APC, leaving a negative Order Total (systematic pattern, e.g. VCOTOpen-25-09-0012.R2: APC 2155, Disc 2155, VAT −409.45, Total −409.45). The invoice shows $0 but the platform/report show a negative amount.',
    notes: 'Precise: fully-waived invoices with VAT 0 / Total 0 are not flagged, and real refunds keep a positive APC (net APC ≠ 0) so never trigger. Neither the totals rule (COL-432a — the negative total is internally consistent) nor the card-vs-invoice comparison catch this, since every source shows the same negative value.' },
  { id: 'COL-410', ticket: 'COL-410', severity: 'error',
    checks: 'A row must NOT carry both an Agreement Discount Name and a Discount Code',
    why: 'Only one discount can be applied/shown per manuscript (confirmed by Romy). Two discounts on one row is an error — the dev fixes them by removing the agreement.',
    notes: 'The IAORL/HINARI "not applicable" cases surface here. Whether a discount was eligible cannot be verified from the report (no source of truth for the intended discount).' },
  { id: 'COL-428', ticket: 'COL-428', severity: 'error',
    checks: 'Discount Amount = Original APC × Discount % (tolerance allows the % being displayed rounded to 2 dp)',
    why: 'Reported wrong "Amount Discounted" (e.g. a 100% waiver showing a 50% HINARI amount). The discount value must match the stated percentage.',
    notes: 'Ceiling: a discount that is wrong but internally self-consistent cannot be detected from the report alone (no source of truth for the intended discount).' },
  { id: 'COL-139', ticket: 'COL-139', severity: 'error',
    checks: 'Discount Amount ≤ Original APC',
    why: 'Regression guard. Fixed bug: the discount was computed on today\'s price while APC used the acceptance-date price, so 2025 articles got a 2026-sized discount that overshot the 2025 APC. A discount can never exceed the price.',
    notes: 'Fixed (both columns now use the acceptance-date price + same currency). Credit notes (negative Original APC) are skipped — the invariant does not apply to them.' },
  { id: 'COL-186', ticket: 'COL-186', severity: 'warning',
    checks: 'Author Country blank while Billing Country is present',
    why: 'Reported missing author country. During import, a failed institution lookup sometimes drops the country too. This flags blanks where a country demonstrably exists elsewhere in the record (a likely lost value).',
    notes: 'WARNING, not a bug. A blank can be legitimate (author submitted no country). Authoritative source is ScholarOne metadata, not this report, so wrongly-blank vs legitimately-blank cannot be confirmed here. Root cause is a known import gap tracked separately; reported examples fixed manually 2026-06-02.' },
  { id: 'COL-62', ticket: 'COL-62', severity: 'warning',
    checks: `Published Date blank for an article accepted more than ${CROSSREF_WINDOW_DAYS} days ago`,
    why: 'Reported missing published date. CH fetches the pub date from CrossRef only 120 days back, so late-activated DOIs missed the window and stayed blank. This flags blanks old enough to be past that window (likely missed), not recent ones.',
    notes: 'WARNING, not a bug. A blank is legitimate for articles not yet published; the authoritative pub date is in CrossRef, not this report. Root cause was a CrossRef sync gap fixed by a manual re-run. Summary reports the total blank-Published-Date count for awareness.' },
  { id: 'COL-102', ticket: 'COL-102', severity: 'error',
    checks: 'reverse_charge VAT ⇒ Customer Tax Id is present',
    why: 'Reverse-charge VAT is only applied when the customer provided a valid VAT ID, so a reverse_charge row must carry a Customer Tax Id. The reported symptom (reverse_charge with a blank tax ID) was caused by the invoice reading the tax ID from the wrong field, so provided IDs were not displayed.',
    notes: 'Fixed — the report now reads the tax ID directly from the order (verified: SCNOW-00087.R2 shows CHE-299.874.279; 0 reverse_charge rows lack a tax ID). Regression guard. The related "EU customer + no VAT ID ⇒ 19% standard on GTV journals" rule needs an EU-country + GTV-journal reference not in the report — not implemented.' },
  { id: 'DND-418', ticket: 'DND-418', severity: 'warning',
    checks: 'A non-USD order\'s Original APC must NOT equal the USD price for the same journal + license',
    why: 'DND-418 = the currency discrepancy: the Original APC was shown in the publisher default currency (USD for Thieme) instead of the order currency, so EUR orders displayed the USD amount (e.g. EUR 1155 when the EUR price is 1040).',
    notes: 'OFF BY DEFAULT (enable with BILLING_CURRENCY_CHECK=1). The self-contained heuristic is unreliable on noisy price data — it flooded 55 false positives on one export because a legitimate EUR price (1040) coincided with a stray USD value. The bug is already fixed in prod. A reliable version needs the Journal Manager price-audit reference (canonical EUR/USD prices), not the report\'s own numbers.' },
  { id: 'DND-292', ticket: 'DND-292', severity: 'warning',
    checks: 'Refund rows are present (Summary metric) and well-formed (negative Order Total + a Credit Memo No.)',
    why: 'Refunds were excluded by the report query; they must be included as they document the CH→Thieme payouts. A refund is a credit note with a negative amount.',
    notes: 'Refund rows are excluded from the order/APC rules (COL-432a/b, COL-428, COL-139) and the metadata rules, since credit-note semantics differ (negative Order Total, retained APC) and would false-trip them. Regression signal: the "Refund rows" Summary metric dropping to 0.' },
]
const RULE_META = new Map(RULES.map((r) => [r.id, r]))

function round(n: number): number {
  return Math.round(n * 100) / 100
}

// ── Report reading + running ───────────────────────────────────────────

/** Newest .xlsx in publisher/src/data/files/billing/, or an explicit override. */
export function resolveBillingReport(explicit?: string, billingDir = dataFilesDir('billing')): string {
  if (explicit && explicit.trim()) {
    if (!fs.existsSync(explicit)) throw new Error(`Report not found: ${explicit}`)
    return explicit
  }
  if (!fs.existsSync(billingDir)) {
    throw new Error(`No billing report. Drop the export in ${billingDir} (or set BILLING_REPORT=).`)
  }
  const files = fs.readdirSync(billingDir)
    .filter((f) => /\.xlsx$/i.test(f) && !f.startsWith('~$'))
    .map((f) => ({ f, m: fs.statSync(path.join(billingDir, f)).mtimeMs }))
    .sort((a, b) => b.m - a.m)
  if (!files.length) throw new Error(`No .xlsx in ${billingDir} (or set BILLING_REPORT=).`)
  return path.join(billingDir, files[0].f)
}

export interface AuditOutcome {
  reportPath: string
  totalRows: number
  rowsWithIssues: number
  byRule: Record<string, number>
  metrics: Record<string, number>
  results: RowResult[]
}

/** Runs every rule over every row of the report. */
export function auditBillingReport(reportPath: string, sheet = 'billing'): AuditOutcome {
  const rows = readExcelFile(reportPath, sheet, 0)
  normalizeColumns(rows) // tolerate renamed export columns (e.g. Invoice Vat → Order Vat)
  const results: RowResult[] = []
  const byRule: Record<string, number> = {}

  // DND-418 currency check is OFF by default: the self-contained heuristic is unreliable on
  // noisy price data (it flooded 55 false positives on one export because a legitimate EUR
  // price coincided with a stray USD value). The bug it guards is already fixed in prod; a
  // reliable version needs the Journal Manager price-audit reference, not the report's own
  // numbers. Opt in with BILLING_CURRENCY_CHECK=1 if you want the heuristic anyway.
  const normalChecks = [...NORMAL_CHECKS]
  if (process.env.BILLING_CURRENCY_CHECK === '1') {
    normalChecks.push(makeCurrencyCheck(buildPriceIndex(rows)))
  }

  rows.forEach((row: any, i: number) => {
    const findings: Finding[] = []
    const checks = isRefund(row) ? REFUND_CHECKS : normalChecks
    for (const check of checks) {
      const f = check(row)
      if (f) { findings.push(f); byRule[f.rule] = (byRule[f.rule] || 0) + 1 }
    }
    if (findings.length) {
      results.push({
        rowIndex: i + 1,
        manuscriptId: str(row[COL.manuscriptId]),
        journal: str(row[COL.journal]),
        orderNumber: str(row[COL.orderNumber]),
        invoiceNumber: str(row[COL.invoiceNumber]),
        currency: str(row[COL.currency]),
        paymentStatus: str(row[COL.paymentStatus]),
        findings,
      })
    }
  })

  // Context metrics (not per-row findings) — e.g. the total blank Author Country count,
  // so the volume is visible even though most blanks can't be confirmed as bugs (COL-186).
  const blankAuthorCountry = rows.filter((r: any) => str(r[COL.authorCountry]) === '').length
  const blankPublishedDate = rows.filter((r: any) => str(r[COL.publishedDate]) === '').length
  const refundRows = rows.filter(isRefund).length
  const metrics = {
    'Blank Author Country (total, incl. legitimate)': blankAuthorCountry,
    'Blank Published Date (total, incl. unpublished)': blankPublishedDate,
    'Refund rows (must be > 0 — included per DND-292)': refundRows,
  }

  return { reportPath, totalRows: rows.length, rowsWithIssues: results.length, byRule, metrics, results }
}

// ── Output workbook ────────────────────────────────────────────────────

/** 'error' if any finding on the row is an error, else 'warning'. */
function rowSeverity(r: RowResult): 'error' | 'warning' {
  return r.findings.some((f) => f.severity === 'error') ? 'error' : 'warning'
}

function flatRow(r: RowResult) {
  return {
    'Severity': rowSeverity(r),
    'Row': r.rowIndex,
    'Manuscript ID': r.manuscriptId,
    'Journal': r.journal,
    'Order Number': r.orderNumber,
    'Invoice Number': r.invoiceNumber,
    'Currency': r.currency,
    'Payment Status': r.paymentStatus,
    'Rules Failed': r.findings.map((f) => f.rule).join(', '),
    'Tickets': [...new Set(r.findings.map((f) => f.ticket))].join(', '),
    'Details': r.findings.map((f) => f.message).join(' | '),
  }
}

export function writeAuditWorkbook(outDir: string, outcome: AuditOutcome) {
  fs.mkdirSync(outDir, { recursive: true })
  const issues = outcome.results.map(flatRow)

  const summary: Array<Record<string, any>> = Object.entries(outcome.byRule)
    .sort((a, b) => b[1] - a[1])
    .map(([rule, count]) => ({
      Rule: rule,
      Ticket: RULE_META.get(rule)?.ticket ?? '',
      Severity: RULE_META.get(rule)?.severity ?? '',
      Check: RULE_META.get(rule)?.checks ?? rule,
      'Rows flagged': count,
    }))
  summary.push({ Rule: '—', Ticket: '', Severity: '', Check: 'Rows with ≥1 issue', 'Rows flagged': outcome.rowsWithIssues })
  summary.push({ Rule: '—', Ticket: '', Severity: '', Check: 'Total rows audited', 'Rows flagged': outcome.totalRows })
  for (const [name, value] of Object.entries(outcome.metrics)) {
    summary.push({ Rule: 'metric', Ticket: '', Severity: '', Check: name, 'Rows flagged': value })
  }

  // "Rules" sheet — the rationale for every check, so a reviewer can see WHY a row is flagged
  // (mirrors docs/COL-434-billing-report-rules.md).
  const rulesSheet = RULES.map((r) => ({
    Rule: r.id, Ticket: r.ticket, Severity: r.severity,
    'What it checks': r.checks, 'Why': r.why, 'Notes / limits': r.notes,
  }))

  // Annotated copy of the FULL report — every original row + column, with the audit
  // findings PREPENDED at the left, so a reviewer sees which rows have issues (and what)
  // in context, without cross-referencing a separate sheet (Romy's COL-434 review ask).
  // Filter "Audit Issue?" = YES in Excel to jump to just the flagged rows.
  const byRow = new Map<number, RowResult>()
  for (const r of outcome.results) byRow.set(r.rowIndex, r)
  let annotated: any[] = []
  try {
    const original = readExcelFile(outcome.reportPath, 'billing', 0)
    annotated = original.map((row: any, i: number) => {
      const res = byRow.get(i + 1)
      return {
        'Audit Issue?': res ? 'YES' : '',
        'Audit Severity': res ? rowSeverity(res) : '',
        'Audit Rules': res ? res.findings.map((f) => f.rule).join(', ') : '',
        'Audit Tickets': res ? [...new Set(res.findings.map((f) => f.ticket))].join(', ') : '',
        'Audit Details': res ? res.findings.map((f) => f.message).join(' | ') : '',
        ...row,
      }
    })
  } catch { /* if the re-read fails, we simply skip the annotated sheet */ }

  const xlsxPath = path.join(outDir, 'billing-report-audit.xlsx')
  const jsonPath = path.join(outDir, 'billing-report-audit.json')
  fs.writeFileSync(jsonPath, JSON.stringify(outcome, null, 2), 'utf-8')

  const writeAll = (target: string) => {
    upsertExcelSheet(target, 'Summary', summary)
    upsertExcelSheet(target, 'Rules', rulesSheet)
    upsertExcelSheet(target, 'Discrepancies', issues.length ? issues : [{ Note: 'No issues found' }], { autofilter: true })
    if (annotated.length) upsertExcelSheet(target, 'Report + Findings', annotated, { autofilter: true })
  }
  let xlsxTarget = xlsxPath
  try {
    writeAll(xlsxPath)
  } catch (err: any) {
    if (String(err?.message || err).includes('EBUSY')) {
      // Main file is open in Excel / being synced by OneDrive — write a complete
      // workbook to a fresh path instead so the run still produces a full deliverable.
      xlsxTarget = path.join(outDir, `billing-report-audit-alt.xlsx`)
      try { fs.rmSync(xlsxTarget, { force: true }) } catch {}
      writeAll(xlsxTarget)
      console.log(`⚠️  ${xlsxPath} is locked (open in Excel / OneDrive sync) — wrote a full copy to ${xlsxTarget}. Close the original to write there directly.`)
    } else {
      throw err
    }
  }

  console.log('\n' + '─'.repeat(70))
  for (const s of summary) console.log(`  ${String(s['Rows flagged']).padStart(5)}  ${s.Rule.padEnd(9)} ${s.Check}`)
  console.log('─'.repeat(70))
  console.log(`📊 ${xlsxTarget}`)
  console.log(`📄 ${jsonPath}`)
  return { xlsxPath: xlsxTarget, jsonPath, summary }
}
