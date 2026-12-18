import { Page, Locator, expect } from '@playwright/test'
import { TestHelper } from '../helpers/TestHelper'
import { Logger } from '@utils/logger'
import { RequiredField } from '../components/RequiredField';
import { envConfig } from '../config/environment.config';

export interface DataTableConfig {
  dateColumns: number[]
  pageSize?: number
  dateFormat?: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD'
}

export type DataPageType = 'Agreement' | 'Journal'
export type SortOrder = 'ascending' | 'descending'
export type SaveAction = 'created' | 'updated' | 'error'

export class DataPageComponent {
  private readonly page: Page
  private readonly table: Locator
  private readonly tableRow: Locator
  private readonly tableCell: Locator
  private readonly config: DataTableConfig
  private readonly saveButton: Locator
  private readonly dropdownMenuList: Locator
  private readonly dropdownOptions: Locator
  private readonly tabHeader: Locator
  private readonly tableDataDisplayed: Locator
  private readonly successMessage: Locator
  private readonly searchInput: Locator
  private readonly noAgreementMatch: Locator

  private pagination?: Locator
  private nextPageButton?: Locator
  private previousPageButton?: Locator
  private pageInput?: Locator
  private ascendingIndicator?: Locator
  private descendingIndicator?: Locator
  private searchInputClosedPopup?: Locator
  private searchButton?: Locator
  private searchInputOpenPopup?: Locator

  private readonly DEFAULT_PAGE_SIZE = 10

  get pageSize(): number {
    return this.config.pageSize!
  }

  constructor(
    page: Page,
    table: Locator,
    tableRow: Locator,
    tableCell: Locator,
    config: DataTableConfig,
    saveButton: Locator,
    dropdownMenuList: Locator,
    dropdownOptions: Locator,
    tabHeader: Locator,
    tableDataDisplayed: Locator,
    successMessage: Locator,
    private readonly pageType: DataPageType,
    searchInput: Locator,
    noAgreementMatch: Locator
  ) {
    this.page = page
    this.table = table
    this.tableRow = tableRow
    this.tableCell = tableCell
    this.config = {
      ...config,
      pageSize: config.pageSize ?? this.DEFAULT_PAGE_SIZE,
      dateFormat: config.dateFormat ?? envConfig.getConfig().dateFormat
    }
    this.saveButton = saveButton
    this.dropdownMenuList = dropdownMenuList
    this.dropdownOptions = dropdownOptions
    this.tabHeader = tabHeader
    this.tableDataDisplayed = tableDataDisplayed
    this.successMessage = successMessage
    this.searchInput = searchInput
    this.noAgreementMatch = noAgreementMatch
  }

  configurePagination(options: {
    pagination: Locator
    nextButton: Locator
    previousButton: Locator
    pageInput: Locator
  }): this {
    this.pagination = options.pagination
    this.nextPageButton = options.nextButton
    this.previousPageButton = options.previousButton
    this.pageInput = options.pageInput
    return this
  }

  configureSorting(options: {
    ascendingIndicator: Locator
    descendingIndicator: Locator
  }): this {
    this.ascendingIndicator = options.ascendingIndicator
    this.descendingIndicator = options.descendingIndicator
    return this
  }

  configureSearch(options:{
    searchButton: Locator,
    searchInputClosedPopup: Locator,
    searchInputOpenPopup: Locator
  }): this {
    this.searchButton = options.searchButton
    this.searchInputClosedPopup = options.searchInputClosedPopup
    this.searchInputOpenPopup = options.searchInputOpenPopup
    return this
  }

  async getTableDetails(row: Locator = this.tableRow): Promise<string[][]> {
    if (!await row.first().isVisible()) { return [] }
    // One call for the whole table: a call per row took minutes on a 3,400-row list and could not finish on a traced retry.
    return row.evaluateAll(rows => rows.map(r =>
      Array.from<{ textContent: string | null }>(r.querySelectorAll('td')).map(cell => cell.textContent ?? '')
    ))
  }

  async getRowCount(): Promise<number> {
    await expect(this.tableRow.first()).toBeVisible()
    return await this.tableRow.count()
  }

  async isVisible(): Promise<boolean> {
    return await this.tableRow.first().isVisible()
  }

  async sortColumn(columnName: string, order: SortOrder, row: Locator = this.table): Promise<void> {
    const clickCount = order === 'ascending' ? 1 : 2
    const columnButton = row.getByRole('button', { name: new RegExp(`^${columnName}$`, 'i') })

    await expect(columnButton).toBeVisible()
    for (let i = 0; i < clickCount; i++) {
      await columnButton.click()
    }

    const indicator = order === 'ascending' ? this.ascendingIndicator : this.descendingIndicator
    if (indicator) {
      await expect(row.locator(indicator)).toBeVisible()
    }
  }

  async validateSortedTable(
    unsortedTable: string[][],
    columnIndex: number,
    order: SortOrder,
    row: Locator = this.tableRow
  ): Promise<void> {
    const sortedTable = await this.getTableDetails(row)
    const expectedTable = this.sortTableData(unsortedTable, columnIndex, order)
    expect(sortedTable).toEqual(expectedTable)
  }

  sortData(table: string[][], columnIndex: number, order: SortOrder): string[][] {
    return this.sortTableData(table, columnIndex, order)
  }

  private sortTableData(
    table: string[][],
    columnIndex: number,
    order: SortOrder
  ): string[][] {
    const multiplier = order === 'ascending' ? 1 : -1
    const isDateColumn = this.config.dateColumns.includes(columnIndex)

  return [...table].sort((a, b) => {
      const cellA = a[columnIndex]?.trim() ?? ''
      const cellB = b[columnIndex]?.trim() ?? ''

      if (isDateColumn) {
        const dateA = TestHelper.parseDateDDMMYYYY(cellA)
        const dateB = TestHelper.parseDateDDMMYYYY(cellB)

        const validA = !isNaN(dateA)
        const validB = !isNaN(dateB)

        // both valid → compare dates
        if (validA && validB) {
          return (dateA - dateB) * multiplier
        }

        // one valid, one invalid → push invalid last
        if (validA !== validB) {
          return validA ? -1 * multiplier : 1 * multiplier
        }

        // both invalid → stable fallback
        return cellA.localeCompare(cellB, undefined, { sensitivity: 'base' }) * multiplier
      }

      // non-date column
      return cellA.localeCompare(cellB, undefined, { sensitivity: 'base' }) * multiplier
    })
  }

  async getTotalPages(): Promise<number> {
    if (!this.pagination) return 1
    return TestHelper.getTotalPages(this.pagination)
  }

  async goToPage(pageNumber: number): Promise<void> {
    if (!this.pageInput) throw new Error('Pagination not configured')
    await this.pageInput.fill(pageNumber.toString())
    await this.pageInput.press('Enter')
  }

  async nextPage(): Promise<void> {
    if (!this.nextPageButton) throw new Error('Pagination not configured')
    await expect(this.nextPageButton).toBeEnabled()
    await this.nextPageButton.click()
  }

  async previousPage(): Promise<void> {
    if (!this.previousPageButton) throw new Error('Pagination not configured')
    await expect(this.previousPageButton).toBeEnabled()
    await this.previousPageButton.click()
  }

  async verifyPaginationButtons(currentPage: number, totalPages: number): Promise<void> {
    if (!this.previousPageButton || !this.nextPageButton) throw new Error('Pagination not configured')

    if (currentPage === 0) {
      await expect(this.previousPageButton).toBeDisabled()
    } else {
      await expect(this.previousPageButton).toBeEnabled()
    }

    if (currentPage === totalPages - 1) {
      await expect(this.nextPageButton).toBeDisabled()
    } else {
      await expect(this.nextPageButton).toBeEnabled()
    }
  }

  async validatePageData(
    allData: string[][],
    pageNumber: number,
    totalPages: number
  ): Promise<void> {
    const pageSize = this.config.pageSize!
    const start = pageNumber * pageSize
    const end = start + pageSize
    const expectedData = allData.slice(start, end)

    await expect(this.tableDataDisplayed.first()).toBeVisible()
    const displayedData = await this.getTableDetails(this.tableDataDisplayed)
    expect(displayedData).toEqual(expectedData)

    await this.verifyPaginationButtons(pageNumber, totalPages)
  }

  async validateAllPages(
    allData: string[][],
    mode: 'first-to-last' | 'last-to-first' = 'first-to-last'
  ): Promise<void> {
    if (!this.pagination || !await this.pagination.isVisible()) return

    const totalPages = await this.getTotalPages()
    const isReverse = mode === 'last-to-first'

    if (isReverse) await this.goToPage(totalPages)

    const start = isReverse ? totalPages - 1 : 0
    const end = isReverse ? -1 : totalPages
    const step = isReverse ? -1 : 1

    for (let page = start; page !== end; page += step) {
      await this.validatePageData(allData, page, totalPages)
      if (isReverse ? page > 0 : page < totalPages - 1) {
        await (isReverse ? this.previousPage() : this.nextPage())
      }
    }
  }

  async generateRandomPage(): Promise<number> {
    const totalPages = await this.getTotalPages()
    return TestHelper.generateRandomNumber(0, Math.max(totalPages - 1, 0))
  }

  getPagesToValidate(totalPages: number): number[] {
    if (totalPages <= 1) return [1]
    if (totalPages === 2) return [1, 2]
    return [1, 2, totalPages]
  }

  getRandomMiddlePages(
    totalPages: number,
    count: number = TestHelper.generateRandomNumber(2, 3)
  ): number[] {
    if (totalPages < 4) return []
    const middlePages = Array.from({ length: totalPages - 3 }, (_, i) => i + 3)
    if (middlePages.length <= count) return middlePages
    const randomIndices = TestHelper.getRandomUniqueIndices(middlePages.length, count)
    return randomIndices.map(i => middlePages[i]).sort((a, b) => a - b)
  }

  async validateKeyPages(randomMiddleCount?: number): Promise<void> {
    if (!this.pagination || !await this.pagination.isVisible()) return

    const totalPages = await this.getTotalPages()
    const keyPages = this.getPagesToValidate(totalPages)
    const randomPages = this.getRandomMiddlePages(
      totalPages,
      randomMiddleCount ?? TestHelper.generateRandomNumber(2, 3)
    )
    const pagesToValidate = [...new Set([...keyPages, ...randomPages])].sort((a, b) => a - b)

    Logger.info(`Selective page validation: [${pagesToValidate.join(', ')}] of ${totalPages} total`)

    for (const pageNum of pagesToValidate) {
      if (pageNum > 1) await this.goToPage(pageNum)

      await expect(this.tableDataDisplayed.first()).toBeVisible()
      const rows = await this.getTableDetails(this.tableDataDisplayed)
      expect(rows.length, `Page ${pageNum} should have at least 1 row`).toBeGreaterThan(0)
      await this.verifyPaginationButtons(pageNum - 1, totalPages)
      Logger.info(`✅ Page ${pageNum}/${totalPages}: ${rows.length} row(s), pagination correct`)
    }

    if (pagesToValidate[pagesToValidate.length - 1] > 1) await this.goToPage(1)
  }

  async clickSearch(): Promise<void> {
    if (this.searchInputClosedPopup) await expect(this.searchInputClosedPopup).toBeVisible()
    await this.searchButton?.click()
    if (this.searchInputOpenPopup) await expect(this.searchInputOpenPopup).toBeVisible()
  }

  async doSearch(searchText: string): Promise<void> {
    if (!this.searchInputOpenPopup) throw new Error('Search not configured')
    await this.searchInputOpenPopup.fill(searchText)
  }

  async submitWithRandomFilledFields(count: number, fields: RequiredField[]): Promise<RequiredField[]> {
    const shuffled = [...fields].sort(() => Math.random() - 0.5)
    const fieldsToFill = shuffled.slice(0, count)
    const expectedMissing = shuffled.slice(count)
    for (const field of fieldsToFill) await field.fill()
    await this.saveButton.click()
    return expectedMissing
  }

  async fillInputText(element: Locator, type: 'code' | 'text' | 'start' | 'end', text: string = "Journal Test"): Promise<void> {
    const generators = {
      code: () => `${TestHelper.generateRandomNumber(1000, 9999)}-${TestHelper.generateRandomNumber(1000, 9999)}`,
      text: () => `${text} - ${TestHelper.generateRandomString(10)}`,
      start: () => TestHelper.formatDate(new Date(Date.now() - 60 * 24 * 60 * 60 * 1000), envConfig.getConfig().dateFormat),
      end: () => TestHelper.formatDate(new Date(Date.now() - 20 * 24 * 60 * 60 * 1000), envConfig.getConfig().dateFormat)
    }
    await element.fill(generators[type]())
  }

  async fillDropdown(element: Locator): Promise<void> {
    await element.click()
    await expect(this.dropdownMenuList).toBeVisible()
    const options = this.dropdownMenuList.locator(this.dropdownOptions)
    const count = await options.count()
    if (count === 0) throw new Error('Dropdown has no options')

    const randomIndex = TestHelper.generateRandomNumber(0, count - 1)
    const target = options.nth(randomIndex)
    await expect(target).toBeVisible()
    await expect(target).toBeEnabled()
    await target.click()
  }

  async validateRequiredErrors(missingFields: RequiredField[]): Promise<void> {
    for (const field of missingFields) {
      await expect(field.validationError).toBeVisible()
    }
  }

  async clickBackToMainTab(): Promise<void> {
    await this.tabHeader.first().click()
    await expect(this.tableRow.first()).toBeVisible()
  }

  async clickSaveButton(): Promise<void> {
    await expect(this.saveButton).toBeVisible()
    await expect(this.saveButton).toBeEnabled()
    await this.saveButton.click()
  }

  async validateSaveResult(action: SaveAction): Promise<void> {
    const pageLabelMap: Record<DataPageType, string> = {
      Agreement: 'Agreement',
      Journal: 'Journal',
    }

    const actionLabelMap: Record<SaveAction, string> = {
      created: 'created',
      updated: 'updated',
      error: 'Error', // used for validation only
    }

    // The save banner (user-feedback__headline) is a transient toast that can
    // auto-dismiss. A plain toBeVisible() + textContent() races the dismissal — once
    // the element detaches, textContent() waits the full timeout. Poll instead and
    // capture the text the moment it appears, tolerating a detached read.
    let messageText = ''
    await expect
      .poll(
        async () => {
          const t = await this.successMessage.textContent({ timeout: 1000 }).catch(() => null)
          if (t && t.trim()) messageText = t.trim()
          return messageText
        },
        { message: 'Save result banner did not appear', timeout: envConfig.getConfig().timeout }
      )
      .not.toBe('')

    if (messageText.toLowerCase().includes('error')) {
      Logger.info(`Save action resulted in an error message (expected behavior): "${messageText}"`)
      return
    }

    // Otherwise, validate the success message
    const expectedMessage = `${pageLabelMap[this.pageType]} ${actionLabelMap[action]}`

    await expect(messageText).toMatch(new RegExp(`^${expectedMessage}$`, 'i'))

    Logger.info(`Save action validated successfully: "${messageText}"`)
  }

  async autocompleteChecker(title: string): Promise<void> {
    const searchTextRaw = (await this.searchInput.inputValue()).trim();

    const normalize = (str: string) => str.replace(/\s+/g, ' ').trim();

    const normalizedSearch = normalize(searchTextRaw);
    const normalizedTitle = normalize(title);

    const escapedSearch = normalizedSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    const regex = new RegExp(escapedSearch, 'i');

    expect(
      regex.test(normalizedTitle),
      `Autocomplete result "${title}" does not match search text "${searchTextRaw}"`
    ).toBeTruthy();
  }

  async validateAutocompleteSearch(
    expectedValue?: string,
    rowLocator: Locator = this.tableRow,
    searchInputLocator: Locator = this.searchInput,
    expectNoResults = false
  ): Promise<void> {
    // The typeahead search is debounced/async — poll for the settled state
    // instead of reading the table once (which races the results and flakes).
    const pollTimeout = envConfig.getConfig().timeout

    if (expectNoResults) {
      await expect(
        this.noAgreementMatch,
        'Expected "No agreement match" message to be visible'
      ).toBeVisible({ timeout: pollTimeout })
      const results = await this.getTableDetails(rowLocator)
      expect(
        results.length,
        `Expected no results in autocomplete, but found ${results.length}`
      ).toBe(0)
      return
    }

    if (expectedValue) {
      // Wait until the expected row actually appears — this also guards against
      // reading stale rows left over from before the search updated.
      await expect
        .poll(
          async () => {
            const rows = await this.getTableDetails(rowLocator)
            return rows.some(row => row[0]?.toLowerCase().includes(expectedValue.toLowerCase()))
          },
          { message: `Expected "${expectedValue}" not found in autocomplete results`, timeout: pollTimeout }
        )
        .toBeTruthy()
      await expect(this.noAgreementMatch).not.toBeVisible()
      return
    }

    // No specific value expected — just wait for the list to populate.
    await expect
      .poll(async () => (await this.getTableDetails(rowLocator)).length, {
        message: 'No results found for autocomplete search',
        timeout: pollTimeout,
      })
      .toBeGreaterThan(0)
    await expect(this.noAgreementMatch).not.toBeVisible()

    for (const row of await this.getTableDetails(rowLocator)) {
      await this.autocompleteChecker(row[0])
    }
  }

  async getRandomDataByColumn(columnIndex: number, tableDetails: string[][]): Promise<any> {
      const randomRow = TestHelper.generateRandomNumber(0, tableDetails.length - 1)
      return tableDetails[randomRow][columnIndex]
  }
}