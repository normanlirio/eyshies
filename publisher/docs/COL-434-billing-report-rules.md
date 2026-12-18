# COL-434 — Thieme Billing Report Automated Testing: Rules & Rationale

Reference for **why** each check exists in the billing-report automation, so anyone asking
"why is this row flagged?" (or "why *isn't* it?") can be pointed here. Covers the parent
ticket (COL-434) and every child ticket it groups.

The audit workbook mirrors this doc: its **Rules** sheet lists the same rule → check →
rationale, and every flagged row carries a **Severity** and **Rules Failed** so it traces back here.

## What this is

Two on-demand tools (under `publisher/tests/tools/`, **not** in the CI matrix):

| Spec | Ticket | Purpose |
|---|---|---|
| `thiemeBillingReportDownload.spec.ts` | COL-433 | Download the report from the export endpoint and verify it opens (retry on the intermittent corruption). Saves a valid `Billing Report.xlsx` for the audit. |
| `thiemeBillingReportAudit.spec.ts` | COL-432/428/410/139/186 | Run the data-integrity rules over the report; write the findings workbook. |

**Run:**
```
cd publisher
# fetch a fresh, verified report (COL-433):
ENVIRONMENT=prod npx playwright test tests/tools/thiemeBillingReportDownload.spec.ts --project=chromium --reporter=line
# audit it (COL-432/428/410/139/186):
npx playwright test tests/tools/thiemeBillingReportAudit.spec.ts --project=chromium --reporter=line
```
Output: `output/billing-report-audit/<date>/billing-report-audit.xlsx` — sheets **Summary**,
**Rules**, **Discrepancies** (flagged rows only), **Report + Findings** (the full report with
audit columns prepended; filter `Audit Issue?` = YES). Findings default to **error** unless noted.

## The rules

### COL-432a — Totals mismatch  · severity: error
- **Checks:** `Original APC − Discount Amount + VAT = Order Total`.
- **Why:** COL-432 reports "numbers not adding up." The goods/tax arithmetic on each row must balance to the Order Total.
- **Notes / limits:** Some flagged rows are **legitimate manual invoice amendments** (e.g. `EIO-2025-03-3713-OA.R3`, amended mid-Jan at Thieme's request), not system bugs. Also, the report can't be cross-checked against the *invoice* (e.g. report price `retailpublishingoptionprice` vs the amended invoice line) — we only have the report, so this is the internal-consistency check. **Findings need a human eye.** **Refund rows are excluded** (see DND-292) — including them previously produced 6 false positives here (31 → 25).

### COL-432b — Account mismatch  · severity: error
- **Checks:**
  - `Account No. = "Payments Made Directly to Thieme"` ⇒ `Total in Account = 0` **and** `Invoice Total > 0` (checked first).
  - `Paid` ⇒ `Total in Account = Order Total − Stripe Fee − Payment Charge`.
  - `Payment Pending / Cancelled` ⇒ `Total in Account = 0`.
- **Why:** COL-432 reports "Paid but 0 in Account" and "Pending showing account values." Money booked to CH's account must reconcile with the order and fees, per payment status — **except** when the publisher receives the payment directly ("Payments Made Directly to Thieme"), where nothing lands in CH's account (0) but the invoice still carries a value (per Romy).
- **Notes / limits:** Formula + per-status expectations confirmed with Romy. The direct-to-Thieme case is checked first because those rows are usually `Paid` and would otherwise wrongly trip the Paid branch — before this rule they produced 6 false "Paid but 0 in Account" flags. No Payment Due / Refund follow their own handling.

### COL-410 — Duplicate discount  · severity: error
- **Checks:** A row must **not** carry both an `Agreement Discount Name` **and** a `Discount Code`.
- **Why:** Only one discount can be applied/shown per manuscript (confirmed by Romy — "only one can be applied, this should be an error"). Two discounts on one row is the defect; the dev remediates by removing the agreement.
- **Notes / limits:** The IAORL/HINARI "not applicable" cases surface here. Whether a discount was *eligible* (e.g. HINARI shouldn't apply to IAORL) **cannot** be verified from the report — there is no source of truth for the intended discount (per Romy, the Billing Report *is* the source of truth, esp. for codeless vouchers).

### COL-428 — Incorrect Amount Discounted  · severity: error
- **Checks:** `Discount Amount = Original APC × Discount %` (tolerance absorbs the % being displayed rounded to 2 decimals).
- **Why:** COL-428 reports a wrong "Amount Discounted" — e.g. a 100% waiver showing a 50% HINARI amount. The discount value must match the stated percentage.
- **Notes / limits (ceiling):** This only catches a wrong discount when it makes the row **internally inconsistent**. A row that is wrong but *self-consistent* (both the amount and the % reflect the wrong discount) can't be detected from the report alone — no source of truth for the intended discount.

### COL-139 — Discount exceeds APC  · severity: error (regression guard)
- **Checks:** `Discount Amount ≤ Original APC`.
- **Why:** A discount can never be larger than the price. **Fixed bug:** the discount was computed on *today's* price while APC used the *acceptance-date* price; since journal prices rose 2025→2026, 2025 articles showed a 2026-sized discount that overshot the 2025 APC (e.g. `ENDOS-2025-25591.R1`, APC 990 / discount 1100).
- **Notes / limits:** Fixed — both columns now use the acceptance-date price + same currency, so they stay consistent regardless of future price changes. Kept as a **regression guard**. Current flags are the IAORL `APC = 0` rows (a discount on a zero price), a different flavor from the original bug.

### COL-186 — Missing author country  · severity: **warning**
- **Checks:** `Author Country` is blank **while** `Billing Country` is present.
- **Why:** COL-186 reports missing author country. Author Country comes from the **manuscript submission metadata (ScholarOne)**, not the billing report and not Ringgold. During import, when the institution lookup fails it **sometimes drops the country too**, even though it was in the source data. This flags blanks where a country demonstrably exists elsewhere in the record — the likely "lost" ones.
- **Notes / limits:** **Warning, not a bug.** A blank can be **legitimate** (the author submitted no country — e.g. `PF-D-25-00020`, `PF-D-25-00027`). We **cannot confirm** wrongly-blank vs legitimately-blank from the report — the authoritative source is ScholarOne. The reported examples were **fixed manually on 2026-06-02**; the underlying cause (country lost when institution lookup fails) is a **known import gap tracked separately**. The **Summary** sheet also reports the *total* blank-Author-Country count for volume awareness.

### COL-62 — Missing Published Date  · severity: **warning**
- **Checks:** `Published Date` blank for an article whose `Datemanuscript Accepted` is more than **120 days** ago.
- **Why:** COL-62 reports missing published dates. CH fetches the pub date from CrossRef but **only looks back 120 days**, so DOIs activated late missed the window and the report's Published Date stayed blank. This flags blanks old enough to be past that window (the likely "missed" ones), not recent blanks.
- **Notes / limits:** **Warning, not a bug.** A blank is legitimate for articles not yet published; the authoritative pub date lives in CrossRef, not this report. Root cause was a CrossRef sync gap, fixed by a manual re-run (reported examples now populated). The 120-day threshold matches CH's CrossRef lookback. **Summary** reports the total blank-Published-Date count for awareness.

### DND-418 — Currency discrepancy (EUR order showing the USD amount)  · **OFF by default**
- **Checks (when enabled with `BILLING_CURRENCY_CHECK=1`):** a non-USD order's `Original APC` must not equal the USD price for the same journal + license.
- **Why:** COL-434's "currency discrepancy" — the Original APC was shown in the publisher's default currency (USD for Thieme) instead of the order currency, so EUR orders displayed the USD amount (e.g. showed EUR 1155 when the EUR price is 1040). **Already fixed in prod.**
- **Status / why it's off:** the self-contained heuristic is **unreliable on noisy price data**. On a clean export it gave 0; on another it **flooded 55 false positives** (all Endoscopy E-Videos) because the legitimate EUR price 1040 coincided with a stray USD value — and the report's own numbers can't distinguish a genuine EUR price from a mislabelled USD one. Since the bug is fixed and a noisy guard erodes trust in the whole report, it's **disabled by default**. A reliable version would join the **Journal Manager price-audit data** (canonical EUR/USD list prices) rather than the report's own values — deferred until/unless currency regressions become a real concern.

### COL-102 — Reverse-charge without a tax ID  · severity: error (regression guard)
- **Checks:** `Order Vat Charge Type = reverse_charge` ⇒ `Customer Tax Id` is present.
- **Why:** Reverse-charge VAT is only applied when the customer provided a valid VAT ID, so a reverse_charge row must carry a Customer Tax Id. **Root cause (fixed):** when the invoice record was built from the order, the tax ID was read from the *wrong field* (secondary/delivery instead of primary billing), so a provided ID never displayed — making reverse_charge rows look ID-less (the charge itself was correct; the ID just wasn't shown). Same root cause made the Swiss `SCNOW-00087.R2` show `exempt` with no ID.
- **Notes / limits:** Fixed — the report now reads the tax ID directly from the order (verified: `SCNOW-00087.R2` shows `CHE-299.874.279`; **0** reverse_charge rows lack a tax ID). Kept as a regression guard. The related **"EU customer + no VAT ID ⇒ 19% standard VAT on GTV journals"** expectation needs an EU-country list + a GTV-journal list (not in the report), so it is **not** implemented.

### DND-292 — Refunds included  · severity: **warning** (+ Summary metric)
- **Checks:** Refund rows (Payment Status = Refund) are **present** (Summary metric, must be > 0) and **well-formed** — a refund is a credit note, so it should have a **negative Order Total** and a **Credit Memo No.** A refund missing either is flagged.
- **Why:** Refunds were being excluded by the report query (filters on `P.Status > 2` / `PKID IS NOT NULL` / `Category = 'APC'`). They must be included — the billing report documents the CH→Thieme payouts, and a refund reduces a payout. The fix includes them; a refund shows as a negative amount (e.g. −209).
- **Notes / limits:** Refund rows are **excluded from the order/APC rules** (COL-432a/b, COL-428, COL-139) and the metadata rules (COL-186, COL-62), because credit-note semantics differ (negative Order Total, original APC retained) and would false-trip those rules. **Concretely, excluding refunds removed 6 false positives from COL-432a (31 → 25 flagged rows)** — before the fix, each refund's negative Order Total failed the `APC − Discount + VAT = Order Total` check. The regression signal is the **Refund rows** metric dropping to 0 (refunds excluded again).

### COL-433 — File format / download integrity  · (separate download spec)
- **Checks:** The downloaded export is a complete, valid `.xlsx` — ZIP/OOXML magic (`PK…`), parses, has the `billing` sheet, has rows. Retries on failure; `BILLING_SAMPLES=N` measures the first-try corruption rate.
- **Why:** COL-433 reports the export intermittently downloading corrupt ("file format is not valid"), opening only after retries. Expected: it always opens.
- **Notes / limits:** Only a **validated** file is saved (a corrupt download never overwrites a good report). Billing report only for now — the **backlog report** URL is still pending from the dev. Root-cause detail (HTML error page vs truncated vs zero-byte, and the ~2-min server-side generation time) is a pending dev question.

## Parent ticket — COL-434 coverage map

COL-434 describes four issue categories. Coverage:

| COL-434 category | Covered by | Status |
|---|---|---|
| Wrong discount calculations | COL-428 + COL-139 | ✅ (with the COL-428 ceiling) |
| Numbers not adding | COL-432a | ✅ |
| Illogical data entry (paid-but-0 / pending-with-value) | COL-432b | ✅ |
| Currency discrepancies (video/E-Videos EUR order showing the USD amount) | DND-418 | ✅ (self-contained heuristic — no external price data needed) |

## Not automatable from the report alone (documented limits)

- **Intended discount / eligibility** (COL-410/428): no source of truth; the report *is* the source of truth. We catch duplicates and internal inconsistencies, not "the wrong discount was chosen but applied consistently."
- **Author country correctness** (COL-186): true source is ScholarOne; we can only flag *likely* losses (blank + country elsewhere).
- **Report-vs-invoice price** (COL-432): we only have the report, not the rendered invoice.
- **Currency discrepancy** (DND-418): covered by a self-contained heuristic; the "distinct pricing" guard means a journal that prices EUR = USD can't be checked (ambiguous), and an authoritative price reference would need the Journal Manager price-audit data.

## Closed-ticket regression guards — status

| Ticket | Title | Status |
|---|---|---|
| COL-139 | Discounted Amount greater than Original APC | ✅ **Done** — rule `COL-139` (`Discount ≤ APC`) |
| COL-186 | Missing author country information | ✅ **Done** — rule `COL-186` (warning; blank AC + Billing Country present) |
| COL-65 | "Pending Payment" showing values for "Total in Account" | ✅ **Covered** by `COL-432b` (Pending ⇒ Total in Account = 0) — no separate rule needed |
| DND-243 | Billing report with no content | ✅ **Covered** by `COL-433` download integrity (valid file + `billing` sheet + rows > 0) |
| COL-62 | Missing Published Date for some articles | ✅ **Done** — rule `COL-62` (warning; blank + accepted >120d ago) |
| DND-292 | Include refunds in the billing report | ✅ **Done** — rule `DND-292` (refunds present + well-formed; refunds excluded from order rules) |
| COL-102 | Billing Report Issues (reverse-charge without tax ID) | ✅ **Done** — rule `COL-102` (reverse_charge ⇒ Customer Tax Id present) |
| DND-418 | Billing Report Issues (currency discrepancy — EUR showing USD amount) | ✅ **Done** — rule `DND-418` (non-USD APC ≠ USD price when currency prices differ) |
| COL-100 | Staging environment billing report | ⚠️ Likely out of scope — we audit **prod** thieme; confirm before adding |

Remaining items are added incrementally as details are provided.
