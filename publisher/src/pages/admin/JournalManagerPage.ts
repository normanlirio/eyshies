import { Page, Locator, expect } from '@playwright/test'
import { BasePage } from './../BasePage'
import { envConfig } from '../../config/environment.config'
import { DataPageComponent, SortOrder } from '../../components/DataPageComponent'
import { API_ENDPOINTS } from '@helpers/Endpoint'
import { Journal } from 'src/data/testData'

export interface JournalOverviewItem {
  productId: string
  name: string
  issn: string
  eissn: string
  isListedInDoaj: boolean
  openAccessStatus: string
  isActive: boolean
}

export interface CollectionOverviewItem {
  id: number
  name: string
  fullName: string
  count: number
}

export interface JournalRow {
  name: string
  issn: string
  eissn: string
  openAccessStatus: string
  active: string
}

export interface CollectionRow {
  name: string
  count: string
}

export const journalColumns = ['Name', 'ISSN', 'EISSN', 'Publishing Model', 'Active'] as const
export type JournalColumn = (typeof journalColumns)[number]

// The "Publishing Model" header renders the API's openAccessStatus. Possible mislabel,
// raised with the team — the mapping lives here only so the tests stay honest about it.
const columnField: Record<JournalColumn, keyof JournalRow> = {
  'Name': 'name',
  'ISSN': 'issn',
  'EISSN': 'eissn',
  'Publishing Model': 'openAccessStatus',
  'Active': 'active',
}

export const toJournalRow = (j: JournalOverviewItem): JournalRow => ({
  name: (j.name ?? '').trim(),
  issn: (j.issn ?? '').trim(),
  eissn: (j.eissn ?? '').trim(),
  openAccessStatus: (j.openAccessStatus ?? '').trim(),
  active: String(j.isActive),
})

/** Client-side search matches name, ISSN, EISSN and OA status (not Active), case-insensitively. */
export const journalsMatchingSearch = (journals: JournalOverviewItem[], term: string): JournalOverviewItem[] => {
  const t = term.toLowerCase()
  return journals.filter(j => [j.name, j.issn, j.eissn, j.openAccessStatus].some(v => (v ?? '').toLowerCase().includes(t)))
}

export const distinctStatuses = (journals: JournalOverviewItem[]): string[] =>
  [...new Set(journals.map(j => j.openAccessStatus).filter(Boolean))]

const rowKey = (r: JournalRow) => [r.name, r.issn, r.eissn, r.openAccessStatus, r.active].join('|')
const sortRows = (rows: JournalRow[]) => [...rows].sort((a, b) => rowKey(a).localeCompare(rowKey(b)))
const sortStrings = (values: string[]) => [...values].sort((a, b) => a.localeCompare(b))
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const exactText = (s: string) => new RegExp(`^\\s*${escapeRegex(s)}\\s*$`)
const normalizeLabel = (s: string) => s.replace(/\*/g, '').replace(/\s+/g, ' ').trim()

/** Blank cells sort last in both directions (observed app behaviour). */
const sortColumnValues = (values: string[], order: SortOrder): string[] => {
  const mult = order === 'ascending' ? 1 : -1
  return [...values].sort((a, b) => {
    if (!a && b) return 1
    if (a && !b) return -1
    return a.localeCompare(b, undefined, { sensitivity: 'base' }) * mult
  })
}

export class JournalManagerPage extends BasePage {
  private readonly heading: Locator
  private readonly description: Locator
  private readonly manageJournalsTab: Locator
  private readonly manageCollectionsTab: Locator
  private readonly journalsPanel: Locator
  private readonly collectionsPanel: Locator
  private readonly journalRows: Locator
  private readonly journalRowsDisplayed: Locator
  private readonly journalHeaderCells: Locator
  private readonly noJournalsMessage: Locator
  private readonly addJournalButton: Locator
  private readonly filterButton: Locator
  private readonly filterDialog: Locator
  private readonly filterCheckboxes: Locator
  private readonly filterOption: (value: string) => Locator
  private readonly tabItems: Locator
  private readonly activeTab: Locator
  private readonly tabToggle: (name: string) => Locator
  private readonly closeActiveTabButton: Locator
  private readonly journalForm: Locator
  private readonly feedbackPopup: Locator
  private readonly feedbackPopupContent: Locator
  private readonly collectionRows: Locator
  private readonly noCollectionsMessage: Locator
  private readonly collectionModal: Locator
  private readonly pagination: Locator

  readonly dataPage: DataPageComponent

  private readonly timeout = envConfig.getConfig().timeout
  private readonly apiStatus = new Map<string, number>()
  private readonly apiBodies = new Map<string, Promise<any>>()
  private readonly blockedWrites: string[] = []
  private listening = false

  constructor(page: Page) {
    const config = envConfig.getConfig()
    super(page, `${config.baseUrl}app/journals`)

    this.heading = page.getByRole('heading', { level: 1, name: Journal.PAGE_TITLE })
    this.description = page.getByText(Journal.PAGE_DESCRIPTION, { exact: true })
    this.manageJournalsTab = page.locator('#journals-tab')
    this.manageCollectionsTab = page.locator('#collections-tab')
    this.journalsPanel = page.locator('#journals-panel')
    this.collectionsPanel = page.locator('#collections-panel')
    this.journalRows = this.journalsPanel.locator('table.data-table__table > tbody > tr')
    this.journalRowsDisplayed = this.journalsPanel.locator("table.data-table__table > tbody > tr:not([style*='display: none'])")
    this.journalHeaderCells = this.journalsPanel.locator('table.data-table__table > thead th')
    this.noJournalsMessage = this.journalsPanel.locator('.data-table__no-search-results')
    this.addJournalButton = this.journalsPanel.getByRole('button', { name: 'Add Journal' })
    this.filterButton = this.journalsPanel.locator("button[title='Filter']")
    this.filterDialog = page.locator("div[class*='card--pop-out']")
    this.filterCheckboxes = this.filterDialog.locator("input[name='filter']")
    this.filterOption = (value) => this.filterDialog.locator(`div.filters__item[label-by="${value}"] label.checkbox__label`)
    this.tabItems = page.locator("ul[class='tabs__header'] > li")
    this.activeTab = page.locator("ul[class='tabs__header'] > li.tabs__header__item--active")
    this.tabToggle = (name) => page.locator("ul[class='tabs__header'] button.tabs__header__toggle").filter({ hasText: exactText(name) })
    this.closeActiveTabButton = this.activeTab.locator('button.tabs__header__close')
    this.journalForm = page.locator('div.journal').filter({ visible: true })
    this.feedbackPopup = page.locator("div[class='user-feedback__container']")
    this.feedbackPopupContent = page.locator("div[class='user-feedback__content'] p")
    this.collectionRows = this.collectionsPanel.locator('table.data-table__table > tbody > tr.data-table__expandable-row')
    this.noCollectionsMessage = this.collectionsPanel.locator('.data-table__no-search-results').last()
    this.collectionModal = page.locator('div.modal__content').filter({ has: page.locator('#col-title') })
    this.pagination = this.journalsPanel.locator("div[class='pagination__pages']")

    this.dataPage = new DataPageComponent(
      page,
      this.journalsPanel.locator('table thead'),
      this.journalRows,
      page.locator('td'),
      { dateColumns: [] },
      this.journalForm.locator('button.dynamic-form__button--save'),
      page.locator("div[class*='is-open'] ul"),
      page.locator('li'),
      page.locator("ul[class='tabs__header'] button"),
      this.journalRowsDisplayed,
      page.locator("h2[class*='user-feedback__headline']"),
      'Journal',
      this.journalsPanel.locator("input[placeholder='Search']"),
      this.noJournalsMessage
    ).configurePagination({
      pagination: this.pagination,
      nextButton: this.journalsPanel.locator("button[title='Go to next page']"),
      previousButton: this.journalsPanel.locator("button[title='Go to previous page']"),
      pageInput: this.journalsPanel.locator('input[step]'),
    })
  }

  // ════════════════════════════════ PRIVATE ════════════════════════════════

  private apiKeyFor(url: string): string | null {
    const collection = url.match(API_ENDPOINTS.collectionJournals)
    if (collection) return `collection:${collection[1]}`
    if (API_ENDPOINTS.journalOverview.test(url)) return 'overview'
    if (API_ENDPOINTS.collectionOverview.test(url)) return 'collections'
    const detail = url.match(API_ENDPOINTS.journalDetail)
    if (detail) return `journal:${decodeURIComponent(detail[1])}`
    return null
  }

  /** Records every JM GET the UI makes, so tests compare against exactly what the page received. */
  private listenToApi(): void {
    if (this.listening) return
    this.listening = true
    this.page.on('response', (res) => {
      if (res.request().method() !== 'GET') return
      const key = this.apiKeyFor(res.url())
      if (!key) return
      this.apiStatus.set(key, res.status())
      this.apiBodies.set(key, res.status() === 200 ? res.json().catch(() => null) : Promise.resolve(null))
    })
  }

  private async waitForApi(key: string): Promise<number> {
    await expect
      .poll(() => this.apiStatus.has(key), { message: `No "${key}" API response was captured`, timeout: this.timeout * 2 })
      .toBe(true)
    return this.apiStatus.get(key)!
  }

  private async apiBody<T>(key: string): Promise<T> {
    const status = await this.waitForApi(key)
    expect(status, `"${key}" API returned HTTP ${status}`).toBe(200)
    return (await this.apiBodies.get(key)) as T
  }

  private async blockJournalWrites(): Promise<void> {
    await this.page.route(API_ENDPOINTS.journalManagement, (route) => {
      const req = route.request()
      if (['GET', 'OPTIONS', 'HEAD'].includes(req.method())) return route.fallback()
      this.blockedWrites.push(`${req.method()} ${req.url()}`)
      return route.abort()
    })
  }

  private async openSearch(panel: Locator): Promise<Locator> {
    if (await panel.locator('.search__area--closed').count()) {
      await panel.locator('button.search__trigger').first().click()
    }
    return panel.locator("input[placeholder='Search']").first()
  }

  private journalRow(name: string): Locator {
    return this.journalRows.filter({ has: this.page.locator(':scope > td:first-child', { hasText: exactText(name) }) })
  }

  private collectionRow(name: string): Locator {
    return this.collectionRows.filter({ has: this.page.locator(`:scope > td[title="${name}"]`) })
  }

  private async readJournalRows(rows: Locator = this.journalRows): Promise<JournalRow[]> {
    return rows.evaluateAll((els: any[]) =>
      els
        .map((r) => [...r.querySelectorAll(':scope > td')].map((td: any) => (td.innerText ?? td.textContent ?? '').trim()))
        .filter((c) => c.length >= 5)
        .map((c) => ({ name: c[0], issn: c[1], eissn: c[2], openAccessStatus: c[3], active: c[4] }))
    )
  }

  private async readCollectionRows(): Promise<CollectionRow[]> {
    return this.collectionRows.evaluateAll((els: any[]) =>
      els.map((r) => {
        const cells = [...r.children] as any[]
        const text = (td: any) => (td?.getAttribute('title') ?? td?.innerText ?? '').trim()
        return { name: text(cells[1]), count: text(cells[2]) }
      })
    )
  }

  private async expandedJournalNames(collection: string): Promise<string[]> {
    const rows = this.collectionRow(collection).locator("tr[class='data-table__row']")
    return (await this.readJournalRows(rows)).map(r => r.name)
  }

  /** Labels of the fields currently showing a validation error inside `container`. */
  private async fieldsWithErrors(container: Locator): Promise<string[]> {
    const labels = await container.locator("[class*='validation-error']").evaluateAll((els: any[]) =>
      els
        .filter((e) => !!(e.offsetWidth || e.offsetHeight))
        .map((e) => {
          let p = e.parentElement
          for (let i = 0; i < 6 && p; i++) {
            const l = p.querySelector('label, legend')
            if (l) return l.innerText
            p = p.parentElement
          }
          return '?'
        })
    )
    return sortStrings([...new Set(labels.map(normalizeLabel))])
  }

  private async selectFormOption(label: string, option: string): Promise<void> {
    const field = this.journalForm.locator('div')
      .filter({ has: this.page.getByText(label, { exact: true }) })
      .filter({ has: this.page.getByRole('combobox') })
      .last()
    await field.getByRole('combobox').click()
    await this.page.locator("div[class*='is-open'] li").filter({ hasText: exactText(option) }).first().click()
  }

  // ════════════════════════════════ NAVIGATION / GETTERS ════════════════════════════════

  /** Opens Journal Manager with all non-GET JM calls blocked; returns the JournalOverview the table was built from. */
  async open(): Promise<JournalOverviewItem[]> {
    this.listenToApi()
    await this.blockJournalWrites()
    await this.navigateWithAuth()
    await this.journalRows.first().waitFor({ state: 'visible', timeout: this.timeout * 2 })
    return this.apiBody<JournalOverviewItem[]>('overview')
  }

  async getJournalRows(): Promise<JournalRow[]> {
    return this.readJournalRows()
  }

  async getFilterOptions(): Promise<string[]> {
    await this.openFilter()
    const values = await this.filterCheckboxes.evaluateAll((els: any[]) => els.map((e) => e.value as string))
    await this.filterDialog.locator("button[aria-label='Close overlay']").click()
    await this.filterDialog.waitFor({ state: 'hidden' })
    return values
  }

  async hasPagination(): Promise<boolean> {
    return this.pagination.isVisible()
  }

  async getCollectionJournals(collection: CollectionOverviewItem): Promise<JournalOverviewItem[]> {
    return this.apiBody<JournalOverviewItem[]>(`collection:${collection.id}`)
  }

  // ════════════════════════════════ ACTIONS ════════════════════════════════

  async sortBy(column: JournalColumn, clicks = 1): Promise<void> {
    const button = this.journalsPanel.locator('thead').getByRole('button', { name: column, exact: true })
    for (let i = 0; i < clicks; i++) await button.click()
  }

  async searchJournals(term: string): Promise<void> {
    const box = await this.openSearch(this.journalsPanel)
    await box.fill(term)
  }

  async clearJournalSearch(): Promise<void> {
    await this.journalsPanel.locator("input[placeholder='Search']").first().fill('')
  }

  async openFilter(): Promise<void> {
    await this.filterButton.click()
    await this.filterDialog.waitFor({ state: 'visible' })
  }

  async applyFilters(statuses: string[]): Promise<void> {
    await this.openFilter()
    for (const status of statuses) await this.filterOption(status).click()
    await this.filterDialog.getByRole('button', { name: Journal.APPLY_FILTERS }).click()
    await this.filterDialog.waitFor({ state: 'hidden' })
  }

  async clearFilters(): Promise<void> {
    await this.openFilter()
    await this.filterDialog.getByRole('button', { name: Journal.CLEAR_FILTERS }).click()
    await this.filterDialog.waitFor({ state: 'hidden' })
  }

  async openJournalFromList(name: string): Promise<void> {
    await this.journalRow(name).click()
  }

  async openJournalByDeepLink(productId: string): Promise<void> {
    const id = encodeURIComponent(productId)
    await this.page.goto(`${this.url}?tab=${id}&active=${id}`, { waitUntil: 'domcontentloaded' })
  }

  async switchToTab(name: string): Promise<void> {
    await this.tabToggle(name).click()
  }

  async backToJournalList(): Promise<void> {
    await this.switchToTab(Journal.MAIN_TAB)
    await this.journalRows.first().waitFor({ state: 'visible' })
  }

  async closeActiveTab(): Promise<void> {
    await this.closeActiveTabButton.click()
  }

  async clickAddJournal(): Promise<void> {
    await this.addJournalButton.click()
    await this.journalForm.getByRole('textbox', { name: 'Title*', exact: true }).waitFor({ state: 'visible' })
  }

  async clickAddJournalExpectingRejection(): Promise<void> {
    await this.addJournalButton.click()
  }

  async saveJournal(): Promise<void> {
    await this.journalForm.locator('button.dynamic-form__button--save').click()
  }

  async cancelJournal(): Promise<void> {
    await this.journalForm.locator('button.button--lg', { hasText: 'Cancel' }).click()
  }

  /** Fills only the four required Information fields; the publishing option stays empty so Save can't pass. */
  async fillRequiredInformation(): Promise<void> {
    await this.journalForm.getByRole('textbox', { name: 'Title*', exact: true }).fill(Journal.READ_ONLY_TITLE)
    await this.selectFormOption('Open Access Status*', 'Hybrid')
    await this.journalForm.getByRole('textbox', { name: /^ISSN\*?$/ }).fill('0000-0000')
    await this.journalForm.getByRole('textbox', { name: /^E-ISSN\*?$/ }).fill('0000-0001')
  }

  async openCollectionsTab(): Promise<CollectionOverviewItem[]> {
    await this.manageCollectionsTab.click()
    await this.collectionRows.first().waitFor({ state: 'visible', timeout: this.timeout * 2 })
    return this.apiBody<CollectionOverviewItem[]>('collections')
  }

  async expandCollection(name: string): Promise<void> {
    const row = this.collectionRow(name)
    await row.locator("button[aria-label='Toggle row']").click()
    await expect(row).toHaveClass(/data-table__expandable-row--expanded/)
  }

  async collapseCollection(name: string): Promise<void> {
    const row = this.collectionRow(name)
    await row.locator("button[aria-label='Toggle row']").click()
    await expect(row).not.toHaveClass(/data-table__expandable-row--expanded/)
  }

  async searchCollections(term: string): Promise<void> {
    const box = await this.openSearch(this.collectionsPanel)
    await box.fill(term)
  }

  async searchInsideCollection(collection: string, term: string): Promise<void> {
    await this.collectionRow(collection).locator("input[placeholder='Search item']").fill(term)
  }

  async clickEditCollection(name: string): Promise<void> {
    await this.collectionRow(name).locator("button[title='Edit']").click()
    await this.collectionModal.waitFor({ state: 'visible' })
  }

  async clickCreateCollection(): Promise<void> {
    await this.collectionsPanel.getByRole('button', { name: 'Create Collection' }).click()
    await this.collectionModal.waitFor({ state: 'visible' })
  }

  async saveCollectionModal(): Promise<void> {
    await this.collectionModal.getByRole('button', { name: 'Save' }).click()
  }

  async cancelCollectionModal(): Promise<void> {
    await this.collectionModal.getByRole('button', { name: 'Cancel' }).click()
    await this.collectionModal.waitFor({ state: 'hidden' })
  }

  // ════════════════════════════════ VERIFIERS ════════════════════════════════

  async validatePage(): Promise<void> {
    await this.verifyUrl(/\/app\/journals/)
    await expect(this.heading).toBeVisible()
  }

  async verifyPageLoaded(): Promise<void> {
    await this.validatePage()
    await expect(this.description).toBeVisible()
    await expect(this.manageJournalsTab).toHaveText(Journal.MANAGE_JOURNALS)
    await expect(this.manageCollectionsTab).toHaveText(Journal.MANAGE_COLLECTIONS)
    await expect(this.manageJournalsTab).toHaveAttribute('aria-selected', 'true')
    await expect(this.manageCollectionsTab).toHaveAttribute('aria-selected', 'false')
  }

  async verifyNoWritesSent(): Promise<void> {
    expect(this.blockedWrites, 'A read-only Journal Manager test tried to save data (request was blocked)').toEqual([])
  }

  async verifyJournalRows(expected: JournalOverviewItem[]): Promise<void> {
    const want = sortRows(expected.map(toJournalRow))
    await expect
      .poll(async () => sortRows(await this.readJournalRows()), { message: 'Journal table rows vs expected', timeout: this.timeout })
      .toEqual(want)
  }

  async verifySortedBy(column: JournalColumn, order: SortOrder, journals: JournalOverviewItem[]): Promise<void> {
    const field = columnField[column]
    const expected = sortColumnValues(journals.map(j => toJournalRow(j)[field]), order)
    await expect
      .poll(async () => (await this.readJournalRows()).map(r => r[field]), { message: `"${column}" column ${order}`, timeout: this.timeout })
      .toEqual(expected)
    const header = this.journalHeaderCells.nth(journalColumns.indexOf(column))
    await expect(header.locator('.sort-type')).toHaveCount(1)
    await expect(header.locator('.sort-type--asc')).toHaveCount(order === 'ascending' ? 1 : 0)
  }

  async verifyNoJournalsMessage(): Promise<void> {
    await expect(this.noJournalsMessage).toHaveText(Journal.NO_JOURNALS_MATCH)
    await expect.poll(async () => (await this.readJournalRows()).length).toBe(0)
  }

  async verifyFilterOptions(expected: string[]): Promise<void> {
    expect(sortStrings(await this.getFilterOptions())).toEqual(sortStrings(expected))
  }

  async verifyFilterBadge(selectedCount: number): Promise<void> {
    await expect(this.filterButton).toHaveText(selectedCount ? new RegExp(`Filter\\s*\\(${selectedCount}\\)`) : exactText('Filter'))
  }

  async verifyJournalDetailLoaded(productId: string): Promise<void> {
    const status = await this.waitForApi(`journal:${productId}`)
    expect(status, `Journal/${productId} detail API returned HTTP ${status}; the journal tab cannot load`).toBe(200)
  }

  async verifyJournalTabActive(journal: JournalOverviewItem): Promise<void> {
    await this.verifyJournalDetailLoaded(journal.productId)
    await expect(this.activeTab).toHaveText(exactText(journal.name))
    const id = escapeRegex(encodeURIComponent(journal.productId))
    await expect(this.page).toHaveURL(new RegExp(`[?&]tab=${id}(&|$)`))
    await expect(this.page).toHaveURL(new RegExp(`[?&]active=${id}(&|$)`))
  }

  /** Open tabs in order. An empty list means only the list is shown (the tab bar is hidden). */
  async verifyOpenTabs(journalTabs: string[]): Promise<void> {
    if (journalTabs.length === 0) {
      await expect(this.tabItems).toHaveCount(0)
      return
    }
    await expect(this.tabItems).toHaveText([Journal.MAIN_TAB, ...journalTabs].map(exactText))
  }

  async verifyJournalForm(journal: JournalOverviewItem): Promise<void> {
    await expect(this.journalForm.getByRole('textbox', { name: 'Title*', exact: true })).toHaveValue(journal.name)
    await expect(this.journalForm.getByRole('textbox', { name: /^ISSN\*?$/ })).toHaveValue(journal.issn ?? '')
    await expect(this.journalForm.getByRole('textbox', { name: /^E-ISSN\*?$/ })).toHaveValue(journal.eissn ?? '')
    const oaField = this.journalForm.locator('div')
      .filter({ has: this.page.getByText('Open Access Status*', { exact: true }) })
      .filter({ has: this.page.getByRole('combobox') })
      .last()
    await expect(oaField.locator('.multiselect-single-label-text')).toHaveText(journal.openAccessStatus)
    const doaj = this.journalForm.getByRole('checkbox', { name: 'Listed in DOAJ?' })
    if (journal.isListedInDoaj) await expect(doaj).toBeChecked()
    else await expect(doaj).not.toBeChecked()
  }

  async verifyNewJournalTab(): Promise<void> {
    await expect(this.activeTab).toHaveText(exactText(Journal.NEW_JOURNAL))
    await expect(this.journalForm.getByRole('heading', { level: 1 })).toHaveText(Journal.NEW_JOURNAL)
    await expect(this.page).toHaveURL(/[?&]active=temp-/)
  }

  async verifyOneNewJournalOnlyPopup(): Promise<void> {
    await expect(this.feedbackPopup).toBeVisible()
    await expect(this.feedbackPopupContent).toHaveText(Journal.ONE_JOURNAL_ONLY_ERROR)
  }

  async verifyJournalFormErrors(expectedLabels: string[]): Promise<void> {
    await expect
      .poll(() => this.fieldsWithErrors(this.journalForm), { message: 'Fields showing a validation error', timeout: this.timeout })
      .toEqual(sortStrings(expectedLabels))
  }

  async verifyBackOnJournalList(): Promise<void> {
    await expect(this.page).not.toHaveURL(/[?&](tab|active)=/)
    await expect(this.journalRows.first()).toBeVisible()
  }

  async verifyCollectionRows(expected: CollectionOverviewItem[]): Promise<void> {
    const want = expected
      .map(c => ({ name: c.name, count: String(c.count) }))
      .sort((a, b) => a.name.localeCompare(b.name))
    await expect
      .poll(async () => (await this.readCollectionRows()).sort((a, b) => a.name.localeCompare(b.name)), { message: 'Collections table vs CollectionOverview API', timeout: this.timeout })
      .toEqual(want)
  }

  async verifyCollectionNames(expected: string[]): Promise<void> {
    await expect
      .poll(async () => sortStrings((await this.readCollectionRows()).map(r => r.name)), { message: 'Collection rows shown', timeout: this.timeout })
      .toEqual(sortStrings(expected))
  }

  async verifyNoCollectionsMessage(): Promise<void> {
    await expect(this.noCollectionsMessage).toHaveText(Journal.NO_COLLECTIONS_MATCH)
  }

  async verifyExpandedCollection(collection: CollectionOverviewItem, journals: JournalOverviewItem[]): Promise<void> {
    expect(journals.length, `"${collection.name}" Journals Count vs collection API`).toBe(collection.count)
    await this.verifyExpandedJournalNames(collection.name, journals.map(j => j.name))
    if (collection.count === 0) {
      await expect(this.collectionRow(collection.name).locator('.data-table__no-search-results')).toBeVisible()
    }
  }

  async verifyExpandedJournalNames(collection: string, expectedNames: string[]): Promise<void> {
    await expect
      .poll(async () => sortStrings(await this.expandedJournalNames(collection)), { message: `Journals inside "${collection}"`, timeout: this.timeout })
      .toEqual(sortStrings(expectedNames))
  }

  async verifyEditCollectionModal(collection: CollectionOverviewItem, journalNames: string[]): Promise<void> {
    await expect(this.collectionModal).toContainText(`Update ${collection.name}`)
    await expect(this.collectionModal.locator('#col-title')).toHaveValue(collection.name)
    const listed = await this.collectionModal.locator("div[class*='list form'] li div[class*='text text--sm']").allInnerTexts()
    expect(sortStrings(listed.map(s => s.trim()))).toEqual(sortStrings(journalNames))
  }

  async verifyCollectionModalErrors(expectedLabels: string[]): Promise<void> {
    await expect
      .poll(() => this.fieldsWithErrors(this.collectionModal), { message: 'Collection modal fields showing a validation error', timeout: this.timeout })
      .toEqual(sortStrings(expectedLabels))
  }
}
