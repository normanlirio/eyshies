/**
 * billingReportRules.spec.ts  (tools — unit tests for billing-audit rule functions, no browser)
 *
 * Run:
 *   npx playwright test tests/tools/billingReportRules.spec.ts --reporter=line
 */
import { test, expect } from '@playwright/test'
import { checkFullDiscountResidualVat } from '../../src/utils/billingReportAudit'

const row = (o: { apc: number | null; disc: number | null; vat: number | null; tot: number | null }) => ({
  'Original Article Processing Charge': o.apc,
  'Discount Amount': o.disc,
  'Order Vat': o.vat,
  'Order Total': o.tot,
})

test.describe('COL-432c — a 100% discount must zero the total', () => {
  test('flags the residual-VAT bug (100% discount, VAT left on full APC → negative total)', () => {
    const f = checkFullDiscountResidualVat(row({ apc: 2155, disc: 2155, vat: -409.45, tot: -409.45 }))
    expect(f?.rule).toBe('COL-432c')
  })

  test('does NOT flag a legitimately fully-waived invoice (VAT 0, total 0)', () => {
    expect(checkFullDiscountResidualVat(row({ apc: 2155, disc: 2155, vat: 0, tot: 0 }))).toBeNull()
  })

  test('does NOT flag a normal undiscounted invoice', () => {
    expect(checkFullDiscountResidualVat(row({ apc: 2155, disc: 0, vat: 409.45, tot: 2564.45 }))).toBeNull()
  })

  test('does NOT flag a partial discount (not 100%)', () => {
    expect(checkFullDiscountResidualVat(row({ apc: 2000, disc: 500, vat: 285, tot: 1785 }))).toBeNull()
  })

  test('does NOT flag a refund-shaped row (APC retained, net APC ≠ 0)', () => {
    expect(checkFullDiscountResidualVat(row({ apc: 2155, disc: 0, vat: 0, tot: -2155 }))).toBeNull()
  })

  test('returns null when required fields are missing', () => {
    expect(checkFullDiscountResidualVat(row({ apc: null, disc: 2155, vat: -409, tot: -409 }))).toBeNull()
  })
})
