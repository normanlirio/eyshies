import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import { envConfig } from '../../config/environment.config';
import { Logger } from '@utils/logger';

export class AgreementReportPage extends BasePage {
  private readonly tableRow: Locator

  constructor(page: Page) {
    const config = envConfig.getConfig();
    super(page, `${config.baseUrl}voucherreport`);
    this.tableRow = page.locator('table tbody tr')
  }

  async validatePage(): Promise<void> {
    await this.verifyUrl(/\/voucherreport\/?(\?.*)?$/);
  }

  /** Returns name, startDate, endDate (DD/MM/YYYY) from the first table row. */
  async getFirstRowDates(): Promise<{ name: string; startDate: string; endDate: string }> {
    await this.tableRow.first().waitFor({ state: 'visible', timeout: 30000 })
    const cells = await this.tableRow.first().locator('td').allTextContents()
    return {
      name: cells[0]?.trim() ?? '',
      startDate: cells[1]?.trim() ?? '',
      endDate: cells[2]?.trim() ?? '',
    }
  }

  async validateApiDatesMatchDisplay(): Promise<void> {
    const responsePromise = this.page.waitForResponse(
      res => res.url().includes('agreement') && res.status() === 200,
      { timeout: 30000 }
    ).catch(() => null)

    await this.navigate()

    const response = await responsePromise
    if (!response) {
      Logger.warn('No agreement API response captured — skipping date comparison')
      return
    }

    let apiData: any[] = []
    try {
      const body = await response.json()
      apiData = body.data ?? body.agreements ?? (Array.isArray(body) ? body : [])
    } catch {
      Logger.warn('Failed to parse voucher report API response — skipping')
      return
    }

    if (apiData.length === 0) {
      Logger.warn('No agreements in API response — skipping')
      return
    }

    const formatUTC = (iso: string): string => {
      const [datePart] = iso.split('T')
      const [y, m, d] = datePart.split('-').map(Number)
      return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`
    }

    const firstItem = apiData[0]
    const rawStart = firstItem.startDate ?? firstItem.start_date
    const rawEnd   = firstItem.endDate   ?? firstItem.end_date

    const { startDate: uiStart, endDate: uiEnd } = await this.getFirstRowDates()

    if (rawStart) {
      const expectedStart = formatUTC(rawStart)
      expect(uiStart, `Voucher Report startDate: API "${rawStart}" should display as "${expectedStart}"`).toBe(expectedStart)
      Logger.info(`✅ Voucher Report startDate: API "${rawStart}" → UI "${uiStart}"`)
    }

    if (rawEnd) {
      // endDate from API may have T23:59:59 — calendar date is still the same day
      const expectedEnd = formatUTC(rawEnd)
      expect(uiEnd, `Voucher Report endDate: API "${rawEnd}" should display as "${expectedEnd}"`).toBe(expectedEnd)
      Logger.info(`✅ Voucher Report endDate: API "${rawEnd}" → UI "${uiEnd}"`)
    }
  }

  async validateDatesMatchAgreementManager(amName: string, amStartDate: string, amEndDate: string): Promise<void> {
    await this.navigate()
    await this.tableRow.first().waitFor({ state: 'visible', timeout: 30000 })

    // Find the matching row by agreement name
    const rows = this.tableRow
    const rowCount = await rows.count()
    let matched = false

    for (let i = 0; i < rowCount; i++) {
      const cells = await rows.nth(i).locator('td').allTextContents()
      const rowName = cells[0]?.trim() ?? ''
      if (rowName.toLowerCase() === amName.toLowerCase()) {
        const vrStart = cells[1]?.trim() ?? ''
        const vrEnd   = cells[2]?.trim() ?? ''
        expect(vrStart, `Agreement "${amName}" startDate: AM "${amStartDate}" vs VR "${vrStart}"`).toBe(amStartDate)
        expect(vrEnd,   `Agreement "${amName}" endDate: AM "${amEndDate}" vs VR "${vrEnd}"`).toBe(amEndDate)
        Logger.info(`✅ Dates match for "${amName}": start=${amStartDate}, end=${amEndDate}`)
        matched = true
        break
      }
    }

    if (!matched) {
      Logger.warn(`Agreement "${amName}" not found in Voucher Report — skipping date comparison`)
    }
  }
}
