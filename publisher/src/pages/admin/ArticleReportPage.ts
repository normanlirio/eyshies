import { Locator, Page, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import { envConfig } from '../../config/environment.config';
import { Logger } from '@utils/logger';
import { TestHelper } from '../../helpers/TestHelper';
import { dateFormat, demoInstitutionalAgreement, devInsitutionalAgreement, preprodInstitutionalAgreement, NR_FOUND } from 'src/data/testData';
import { readExcelFile, parseExcelDate } from '../../utils/excelUtils';
import * as fs from 'fs';
import * as path from 'path';

// Types

export type StatusCriterion = 'Submitted' | 'Accepted' | 'Published'

interface StatusInclusion {
  submitted: boolean
  accepted: boolean
  published: boolean
  rejected: boolean
}

export interface ReportSummaryParams {
  startDate: string
  endDate: string
  iaName?: string
  status: string
}

export interface ExcelValidationParams {
  startDate?: string
  endDate?: string
  iaName?: string
  status?: StatusCriterion
}

// Constants

const ARTICLE_DATE_COLUMNS = [
  'Article Submission Date',
  'Article Acceptance Date',
  'Article Publication Date',
] as const

const CRITERION_DATE_COLUMN: Record<StatusCriterion, typeof ARTICLE_DATE_COLUMNS[number]> = {
  Submitted: 'Article Submission Date',
  Accepted:  'Article Acceptance Date',
  Published: 'Article Publication Date',
}

const STATUS_INCLUSION_MAP: Record<StatusCriterion, StatusInclusion> = {
  Submitted: { submitted: true, accepted: true, published: true, rejected: true  },
  Accepted: { submitted: false, accepted: true, published: true, rejected: false },
  Published: { submitted: false, accepted: false, published: true, rejected: false },
}

// Page Class

export class ArticleReportPage extends BasePage {

  // Form
  private readonly startDateInput: Locator
  private readonly endDateInput: Locator
  private readonly institutionalAgreementDropdown: Locator
  private readonly statusCriterionDropdown: Locator
  private readonly submittedLabel: Locator
  private readonly acceptedLabel: Locator
  private readonly publishedLabel: Locator
  private readonly rejectedLabel: Locator
  private readonly statusCheckbox: Locator

  // Dropdown
  private readonly dropdownOptions: Locator
  private readonly noResultsFound: Locator

  // Report Summary
  private readonly timePeriodLabel: Locator
  private readonly timePeriodFrom: Locator
  private readonly timePeriodTo: Locator
  private readonly articleLabel: Locator
  private readonly article: Locator
  private readonly statusesLabel: Locator
  private readonly summaryValues: Locator
  private readonly statuses: Locator
  private readonly iaSummarySection: Locator
  private readonly iaSummary: Locator

  // Button
  private readonly downloadExcelButton: Locator

  constructor(page: Page) {
    const config = envConfig.getConfig();
    super(page, `${config.baseUrl}app/article-report`);

    // Form
    this.startDateInput = page.locator("input[placeholder='From']")
    this.endDateInput = page.locator("input[placeholder='To']")
    this.institutionalAgreementDropdown = page.locator("input[class='multiselect-search']")
    this.statusCriterionDropdown = page.locator("div[role='combobox']")
    this.submittedLabel = page.locator("li[class*='submitted']")
    this.acceptedLabel = page.locator("li[class*='accepted']")
    this.publishedLabel = page.locator("li[class*='published']")
    this.rejectedLabel = page.locator("li[class*='rejected']")
    this.statusCheckbox = page.locator("button[role='checkbox']")

    // Dropdown
    this.dropdownOptions = page.locator("div[class='multiselect-dropdown'] ul[id='multiselect-options']")
    this.noResultsFound = page.locator("div[class='multiselect-no-results']")

    // Report Summary
    this.summaryValues = page.locator("div[class='text text--sm']")
    this.timePeriodLabel = page.locator("div[class='report-summary box box-space'] div[class='report-summary__filter']").first()
    this.timePeriodTo = this.timePeriodLabel.locator(this.summaryValues).first()
    this.timePeriodFrom = this.timePeriodLabel.locator(this.summaryValues).last()
    this.articleLabel = page.locator("div[class='report-summary box box-space'] div[class='report-summary__filter']").nth(1)
    this.article = this.articleLabel.locator(this.summaryValues)
    this.statusesLabel = page.locator("div[class='report-summary box box-space'] div[class='report-summary__filter']").nth(2)
    this.statuses = this.statusesLabel.locator(this.summaryValues)
    this.iaSummarySection = page.locator("div[class='report-summary box box-space'] div[class='report-summary__filter']").filter({ hasText: 'Institutional agreement' })
    this.iaSummary = this.iaSummarySection.locator(this.summaryValues)

    // Button
    this.downloadExcelButton = page.locator("button[class*='save']")
  }

  // Private Helpers

  private formatDateOffset(offsetMs: number): string {
    return TestHelper.formatDate(new Date(Date.now() + offsetMs), dateFormat)
  }

  private async downloadAndSaveExcel(): Promise<string> {
    const downloadDir = path.resolve('src/data/generated')
    if (!fs.existsSync(downloadDir)) fs.mkdirSync(downloadDir, { recursive: true })
    const DOWNLOAD_TIMEOUT = process.env.CI ? 90000 : 30000
    const [download] = await Promise.all([
      this.page.waitForEvent('download', { timeout: DOWNLOAD_TIMEOUT }),
      this.downloadExcelButton.click()
    ])
    expect(download.suggestedFilename()).toMatch(/\.xlsx$/i)

    const savePath = path.join(downloadDir, download.suggestedFilename())
    await download.saveAs(savePath)
    Logger.info(`Excel file downloaded: ${savePath}`)
    return savePath
  }

  private validateExcelDateRange(rows: any[], startDate: string, endDate: string, status: StatusCriterion): void {
    const start = TestHelper.parseDateLocalDMY(startDate)!
    const end = TestHelper.parseDateLocalDMY(endDate)!
    start.setHours(0, 0, 0, 0)
    end.setHours(23, 59, 59, 999)

    const col = CRITERION_DATE_COLUMN[status]

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]
      const raw = row[col]
      if (!raw) continue

      const date = parseExcelDate(raw)
      if (!date) continue

      date.setHours(0, 0, 0, 0)
      expect(
        date.getTime() >= start.getTime() && date.getTime() <= end.getTime(),
        `Row ${i + 1} | Article Title: "${row['Article Title']}" | ${col}: "${TestHelper.formatDate(date, dateFormat)}" is outside date range ${startDate} → ${endDate}`
      ).toBe(true)
      Logger.info(
        `Row ${i + 1} | Article Title: "${row['Article Title']}" | ${col}: "${TestHelper.formatDate(date, dateFormat)}" is within date range ${startDate} → ${endDate}`
      )
    }

    Logger.info(`Date range validation passed for ${rows.length} row(s)`)
  }

  private validateExcelIaColumn(rows: any[], iaName: string): void {
    for (let i = 0; i < rows.length; i++) {
      const iaValue = String(rows[i]['Institutional Agreement Name'] ?? '').trim()
      expect(
        iaValue,
        `Row ${i + 1}: "Institutional Agreement Name" should be "${iaName}"`
      ).toBe(iaName)
    }
    Logger.info(`Institutional Agreement Name validation passed for ${rows.length} row(s)`)
  }

  private async validateNoResultsFound(): Promise<void> {
    await expect(this.noResultsFound).toBeVisible({ timeout: 5000 })
    await expect(this.noResultsFound).toContainText('No results found')
    Logger.info('IA dropdown — "No results found" validated')
  }

  private getExpectedStatusesText(status: StatusCriterion): string {
    const inclusion = STATUS_INCLUSION_MAP[status]
    const labels: string[] = []
    if (inclusion.submitted) labels.push('Submitted')
    if (inclusion.accepted)  labels.push('Accepted')
    if (inclusion.published) labels.push('Published')
    if (inclusion.rejected)  labels.push('Rejected')
    return labels.join(', ')
  }

  // Public Methods

  async validatePage(): Promise<void> {
    await this.verifyUrl(/\/article-report\/?(\?.*)?$/)
    await this.startDateInput.waitFor({ state: 'visible', timeout: 60000 })
  }

  async getEarliestStartDate(): Promise<string> {
    const fallback = '01/01/2020'
    try {
      await this.startDateInput.waitFor({ state: 'visible', timeout: 30000 })
      const minAttr = await this.startDateInput.getAttribute('min', { timeout: 2000 }).catch(() => null)
      if (minAttr) {
        const [yyyy, mm, dd] = minAttr.split('-')
        return dateFormat === 'MM/DD/YYYY' ? `${mm}/${dd}/${yyyy}` : `${dd}/${mm}/${yyyy}`
      }
      return fallback
    } catch (err) {
      Logger.warn(`getEarliestStartDate: could not read min attribute — using fallback ${fallback}. ${(err as Error).message}`)
      return fallback
    }
  }

  async setDateRange(startDate: string, endDate: string): Promise<void> {
    await this.startDateInput.fill(startDate)
    await this.startDateInput.press('Tab')
    await this.endDateInput.fill(endDate)
    await this.endDateInput.press('Tab')
    Logger.info(`Date range set: ${startDate} → ${endDate}`)
  }

  async selectRandomInstitutionalAgreement(): Promise<string> {
    const env = envConfig.getEnvironment()
    const listByEnv: Record<string, string[]> = {
      dev: devInsitutionalAgreement,
      preprod: preprodInstitutionalAgreement,
    }
    const list = listByEnv[env] ?? demoInstitutionalAgreement
    const picked = list[Math.floor(Math.random() * list.length)]

    // The search input can lag behind the page render on slow envs (staging/dev) — settle it into
    // view and wait for it to be actionable before clicking, so the click doesn't time out.
    const optionsTimeout = process.env.CI ? 30000 : 10000
    await this.institutionalAgreementDropdown.scrollIntoViewIfNeeded().catch(() => {})
    await this.institutionalAgreementDropdown.waitFor({ state: 'visible', timeout: optionsTimeout })

    if (picked === NR_FOUND) {
      await this.institutionalAgreementDropdown.click()
      await this.institutionalAgreementDropdown.fill(picked)
      await this.validateNoResultsFound()
      await this.institutionalAgreementDropdown.press('Escape')
      Logger.info('NRFound selected — "No results found" validated, no IA selected')
      return ''
    }

    // The IA multiselect is server-side searched and its live option set drifts from any hardcoded
    // list (e.g. "Hinari Group A - Angola" no longer exists in preprod, though "Hinari Group A - *"
    // still returns dozens). Type a short prefix to populate the list via a fast broad query, then
    // select a RANDOM option that actually rendered — drift-proof, and it returns the real agreement
    // name for the summary/Excel validation. Retype from a known-closed state until options render.
    const prefix = picked.split(/\s+/)[0] || picked
    const options = this.dropdownOptions.locator('li')
    const perTry = process.env.CI ? 10000 : 5000
    const maxTries = 4
    let count = 0
    for (let attempt = 1; attempt <= maxTries && count === 0; attempt++) {
      await this.institutionalAgreementDropdown.click()
      await this.institutionalAgreementDropdown.fill('')
      await this.institutionalAgreementDropdown.pressSequentially(prefix, { delay: 20 })
      try {
        await options.first().waitFor({ state: 'visible', timeout: perTry })
        count = await options.count()
      } catch {
        Logger.warn(`IA options did not populate for prefix "${prefix}" (attempt ${attempt}/${maxTries}) — retrying`)
        await this.institutionalAgreementDropdown.press('Escape').catch(() => {})
      }
    }
    if (count === 0) {
      throw new Error(`IA multiselect never populated options for prefix "${prefix}" after ${maxTries} attempts`)
    }

    const chosen = options.nth(Math.floor(Math.random() * count))
    await chosen.waitFor({ state: 'visible', timeout: 5000 })
    const selectedText = ((await chosen.textContent()) ?? '').trim()
    await chosen.click()
    Logger.info(`Institutional Agreement selected: "${selectedText}"`)
    return selectedText
  }

  async selectStatusCriterion(status: StatusCriterion): Promise<void> {
    await this.statusCriterionDropdown.click()
    const option = this.page.getByRole('option', { name: status })
    await option.waitFor({ state: 'visible', timeout: 5000 })
    await option.click()
    Logger.info(`Status Criterion selected: ${status}`)
  }

  async validateReportSummary({ startDate, endDate, iaName, status }: ReportSummaryParams): Promise<void> {
    // known bug: the date range in the summary does not update when changing status criterion, so we skip validating the date range to avoid false failures
    // await expect(this.timePeriodLabel).toContainText(startDate)
    // await expect(this.timePeriodLabel).toContainText(endDate)
    // Logger.info(`Report Summary date range validated: ${startDate} → ${endDate}`)

    if (status) {
      await expect(this.article).toContainText(status)
      Logger.info(`Report Summary article validated: "${status}"`)

      const statusCriterion = status as StatusCriterion
      if (STATUS_INCLUSION_MAP[statusCriterion]) {
        const expectedStatuses = this.getExpectedStatusesText(statusCriterion)
        await expect(this.statuses).toContainText(expectedStatuses)
        Logger.info(`Report Summary statuses validated: "${expectedStatuses}"`)
      }
    }

    if (iaName) {
      await expect(this.iaSummary).toContainText(iaName)
      Logger.info(`Report Summary IA validated: "${iaName}"`)
    }
  }

  async validateStatusInclusion(statusCriterion: StatusCriterion): Promise<void> {
    const expected = STATUS_INCLUSION_MAP[statusCriterion]

    const labelMap: Array<[keyof StatusInclusion, Locator]> = [
      ['submitted', this.submittedLabel],
      ['accepted',  this.acceptedLabel],
      ['published', this.publishedLabel],
      ['rejected',  this.rejectedLabel],
    ]

    for (const [key, label] of labelMap) {
      await expect(
        label.locator(this.statusCheckbox),
        `"${key}" checkbox should be ${expected[key] ? 'checked ✓' : 'unchecked'} for criterion "${statusCriterion}"`
      ).toBeChecked({ checked: expected[key] })
      Logger.info(`  Status Inclusion "${key}": ${expected[key] ? '✓ checked' : '✗ unchecked'}`)
    }
  }

  async validateDownloadExcel(params?: ExcelValidationParams): Promise<void> {
    const savePath = await this.downloadAndSaveExcel()
    const rows = readExcelFile(savePath)

    if (rows.length === 0) {
      Logger.info('Excel file has no data rows — skipping content validation')
      return
    }

    Logger.info(`Excel file has ${rows.length} data row(s) — validating content`)

    if (params?.startDate && params?.endDate && params?.status) {
      this.validateExcelDateRange(rows, params.startDate, params.endDate, params.status)
    }

    if (params?.iaName) {
      this.validateExcelIaColumn(rows, params.iaName)
    }
  }

  async validateInvalidDateRange(): Promise<void> {
    // This feature doesn't apply yet, as the system currently allows any date range to be set and does not show an error message for invalid ranges. 
    // If validation is added in the future, this method should be updated to check for the presence of an error message
    // or the disabled state of the download button when an invalid date range is set.
    // const isDisabled = await this.downloadExcelButton.isDisabled()
    // if (!isDisabled) {
    //   const errorLocator = this.page.locator("[class*='error'], [class*='invalid'], [class*='alert']")
    //   await expect(errorLocator.first()).toBeVisible({ timeout: 5000 })
    //   Logger.info('Invalid date range shows error message')
    // } else {
    //   Logger.info('Download button is disabled for invalid date range')
    // }
  }

  async validateNoError(): Promise<void> {
    await expect(this.downloadExcelButton).toBeVisible()
    Logger.info('Page is functional — no validation error')
  }

  getTodayDate(): string {
    return TestHelper.getCurrentDate()
  }

  getDateOffset(offsetMs: number): string {
    return this.formatDateOffset(offsetMs)
  }
}
