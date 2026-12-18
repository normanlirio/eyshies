import * as fs from 'fs'
import * as XLSX from 'xlsx'

/**
 * A billing-report row reduced to the fields the COL-440 platform cross-check needs.
 * NOTE: the columns aren't renamed yet — the sequential number is in "Invoice Ref" and the old
 * ChronosHub id is in "Invoice Number".
 */
export interface BillingReportRow {
  orderNumber: string
  manuscriptId: string
  invoiceNumber: string // old ChronosHub id (report column "Invoice Number")
  invoiceRef: string    // sequential number (report column "Invoice Ref")
  invoiceTotal: number  // report column "Invoice Total"
  creditMemoNo: string
}

/** Read the `billing` sheet of a downloaded report into typed rows. */
export function loadBillingReportRows(reportPath: string, sheet = 'billing'): BillingReportRow[] {
  const wb = XLSX.read(fs.readFileSync(reportPath))
  const raw = XLSX.utils.sheet_to_json(wb.Sheets[sheet], { defval: null }) as Record<string, unknown>[]
  const s = (v: unknown) => (v == null ? '' : String(v).trim())
  return raw.map((r) => ({
    orderNumber: s(r['Order Number']),
    manuscriptId: s(r['Manuscript Id']),
    invoiceNumber: s(r['Invoice Number']),
    invoiceRef: s(r['Invoice Ref']),
    invoiceTotal: Number(r['Invoice Total'] ?? NaN),
    creditMemoNo: s(r['Credit Memo No.']),
  }))
}
