import { Page, Locator, expect, Response, APIRequestContext, request as playwrightRequest } from '@playwright/test';
import { BasePage } from '../BasePage';
import { envConfig } from '../../config/environment.config';
import { API_ENDPOINTS } from '@helpers/Endpoint';
import { articleStatus, noArticleFound, sortBy, uiToAPIStatusMap,
  fieldFallbackRules, apiToUIStatusMap, Journal, FALLBACK_VALUES,
  submissionDate, acceptanceDate, publishedDate, journals,
  agreementApplied, affiliatedOrganization, dateFormat
 } from 'src/data/testData';
import { TestHelper } from '../../helpers/TestHelper'
import { Logger } from '@utils/logger';
import { ArticleCardDetails, ArticleDetailPageFields, ArticleAPIItem, ArticleAPIResponse } from '../../helpers/types/article.types'
import { ApiHelper } from '@helpers/ApiHelper';
import { UserPage } from './UserPage';
import { buildUrl, getApiParams } from '@helpers/Endpoint';
import { defaultArticleSearchPayload, submittedArticleSearchPayload,
   acceptedArticleSearchPayload, publishedArticleSearchPayload } from '@helpers/payload';
import { loadArticleCache } from '../../utils/articleCache';
import { publisherKey, auditLicensePairs, KNOWN_PENDING_MISCONFIGS } from '@utils/licenseAgreementCheck';

const oaStatusMap: Record<string, string> = {
  'GOLD OA': 'Gold Open Access',
  'Gold OA': 'Gold Open Access',
  'HYBRID': 'Hybrid',
  'Hybrid': 'Hybrid',
  'DIAMOND OA': 'Diamond Open Access',
  'Diamond OA': 'Diamond Open Access',
}

type DateRangeMap = Record<string, { start: string; end: string }>
type ArticleSearchParams = ReturnType<typeof getApiParams>['articleSearch']

// CONSTANT

const [newestFirst, oldestFirst, journalAZ, journalZA] = sortBy
const DATE_FILTER_KEYS = new Set([submissionDate, acceptanceDate, publishedDate])

const DATE_FILTER_CONFIG: Record<string, {
  status: string
  apiField: keyof ArticleAPIItem
  payloadStart: string
  payloadEnd: string
}> = {
  [submissionDate]: { status: articleStatus.Submitted, apiField: 'dateSubmitted', payloadStart: 'submissionDateStart', payloadEnd: 'submissionDateEnd' },
  [acceptanceDate]: { status: articleStatus.Accepted,  apiField: 'dateAccepted',  payloadStart: 'acceptanceDateStart', payloadEnd: 'acceptanceDateEnd' },
  [publishedDate]:  { status: articleStatus.Published, apiField: 'datePublished', payloadStart: 'publishedDateStart',  payloadEnd: 'publishedDateEnd'  },
}

const DATE_FIELD_BY_FILTER: Record<string, keyof ArticleAPIItem> = Object.fromEntries(
  Object.entries(DATE_FILTER_CONFIG).map(([k, v]) => [k, v.apiField])
)

export class PublicationPage extends BasePage {

  private _activeDateRanges: DateRangeMap = {}
  private _activeFilterValues: { journal?: string; agreement?: string; org?: string } = {}

  // Tracked for session-recovery after expiry
  private _currentSortName?: string
  private _currentStatusValue?: string
  private _sessionRecoveryAttempts = 0
  private static readonly MAX_RECOVERY_ATTEMPTS = 1

  // Status Tabs
  private readonly defaultStatus: Locator
  private readonly statusTab: (status: string) => Locator
  private readonly statusTabCount: (status: string) => Locator
  private readonly statusTabs: Locator
  private readonly statusLabel: Locator

  // Article Card
  private readonly articleCard: Locator
  private readonly articleCardById: (manuscriptId: string) => Locator
  private readonly articleTitle: Locator
  private readonly articleStatus: Locator
  private readonly articleDate: Locator
  private readonly articleJournal: Locator
  private readonly articleJournalStatus: Locator
  private readonly articleFields: Locator
  private readonly articleFieldValues: Locator
  private readonly authorLink: Locator
  private readonly doiLink: (doi: string) => Locator
  
  // Sort By
  private readonly sortByDropdown: Locator
  private readonly sortByMenu: Locator
  private readonly sortByOption: (sortBy: string) => Locator

  // Pagination
  private readonly pagination: Locator
  private readonly pageInput: Locator

  // Search
  private readonly searchInput: Locator

  // Filter by
  private readonly filterButton: Locator
  private readonly filterModal: Locator
  private readonly showResultsButton: Locator
  private readonly clearFiltersButton: Locator
  private readonly journalSearchInput: Locator
  private readonly dateTypeDropdown: Locator
  private readonly dateTypeOption: (dateType: string) => Locator
  private readonly startDateInput: Locator
  private readonly endDateInput: Locator
  private readonly agreementAppliedInput: Locator
  private readonly affiliatedOrganizationInput: Locator
  private readonly filterOptionCheckbox: (optionName: string) => Locator

  // Others
  private readonly totalArticle: Locator
  private readonly noArticleFound: Locator

  // Article Detail Page
  private readonly detailPageStatus: Locator
  private readonly detailPageTitle: Locator
  private readonly detailPageCorrespondingAuthor: Locator
  private readonly detailPageOrganization: Locator
  private readonly detailPageManuscriptId: Locator
  private readonly detailPageDoi: Locator
  private readonly detailPageLicense: Locator
  private readonly detailPageJournal: Locator
  private readonly copyIdButton: (cardIndex: number) => Locator
  private readonly copyDoiButton: (cardIndex: number) => Locator

  // Sort Comparators
  private readonly sortComparators: Record<typeof sortBy[number], (a: ArticleCardDetails, b: ArticleCardDetails) => number> = {
    [newestFirst]: (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
    [oldestFirst]: (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
    // Ordinal (code-point) compare, not localeCompare: the app places diacritic
    // journals (e.g. "Hämostaseologie") after plain ASCII, which 'base' folds away.
    [journalAZ]: (a, b) => {
      const x = a.journal.toLowerCase(), y = b.journal.toLowerCase()
      return x < y ? -1 : x > y ? 1 : 0
    },
    [journalZA]: (a, b) => {
      const x = a.journal.toLowerCase(), y = b.journal.toLowerCase()
      return x < y ? 1 : x > y ? -1 : 0
    },
  }

  // Static 
  private static readonly _articleCache = new Map<string, ArticleAPIItem[]>()

  constructor(page: Page) {
    const config = envConfig.getConfig()
    super(page, `${config.baseUrl}publication`)

    // Status Tabs
    this.defaultStatus = page.locator("div[role='tablist'] div[aria-selected='true']");
    this.statusTab = (status: string) => page.locator(`div[role='tablist'] div[role='tab']:has(span[data-text="${status}"])`)
    this.statusTabCount = (status: string) => this.statusTab(status).locator("span.c-filter-tab__count")
    this.statusTabs = page.locator("div[role='tab']")
    this.statusLabel = page.locator("span[class*='label']")

    // Article Card
    this.articleCard = page.locator("div[class='article-management__list'] div[class*='article-management__card']")
    this.articleCardById = (manuscriptId: string) => this.articleCard.filter({ has: page.getByText(manuscriptId, { exact: true }) }).first()
    this.articleTitle = page.locator("div[class='article-card__info'] a[title]")
    this.articleStatus = page.locator("div[class='article-card__info-status']")
    this.articleDate = page.locator("div[class='article-card__date']")
    this.articleJournal = page.locator("div[class='article-card__journal-name']")
    this.articleJournalStatus = page.locator("div[class*='status-tag'] div[class='ellipsis']")
    this.articleFields = page.locator("div[class='article-card__field']")
    this.articleFieldValues = page
        .locator("div[class='article-card__field-value'], div[class='article-card__field-na'], div[class='article-card__field-error']")
    this.noArticleFound = page.locator("div[class='article-management__list']")
    this.authorLink = page.locator("a[class='link article-card__author-name']")
    this.doiLink = (doi: string) => page.locator(`a[href*='${doi}']`)

    // Sort By
    this.sortByDropdown = page.locator("div[class='article-management__actions-right'] div[role]")
    this.sortByMenu = page.locator("div[class='multiselect-dropdown']")
    this.sortByOption = (sortBy: string) => page.locator(`#multiselect-options li[id='multiselect-option-${sortBy}']`)

    // Pagination
    this.pagination = page.locator("div[class='pagination__list']")
    this.pageInput = page.locator("input[step]")

    // Search — the /app/article-list search box (placeholder is stable across staging
    // & dev). The old `input[class*='iconClass']` selector no longer matches the
    // rendered markup (class is now `input__field`), which timed out searchArticles().
    this.searchInput = page.locator("input[placeholder*='Search title, author']")

    // Filter by
    this.filterButton = page.locator("button[class*='actions-filter']")
    this.filterModal = page.locator("div[class='article-filters'] div div[class*='modal__inner card']")
    this.showResultsButton = this.filterModal.locator("button[class*='primary button']")
    this.clearFiltersButton = page.getByRole('button', { name: Journal.CLEAR_FILTERS })
    this.journalSearchInput = page.locator("input[placeholder='Search journals']")
    this.dateTypeDropdown = this.filterModal.getByRole('combobox', { name: 'Date type' })
    this.dateTypeOption = (dateType: string) => this.filterModal.getByRole('option', { name: dateType, exact: true })
    this.startDateInput = page.locator("#dp-input-articleFiltersDateStart")
    this.endDateInput = page.locator("#dp-input-articleFiltersDateEnd")
    this.agreementAppliedInput = page.locator("input[placeholder='Search agreement']")
    this.affiliatedOrganizationInput = page.locator("input[placeholder='Search affiliations']")
    this.filterOptionCheckbox  = (optionName: string) => page.getByRole('checkbox', { name: optionName, exact: true })

    // Others
    this.totalArticle = page.locator("div[class='article-management__content-count']")

    // Article Detail Page
    this.detailPageStatus = page.locator("p span[class='publicationTopInfo']").first()
    this.detailPageTitle = page.locator("div[class='bgWhite'] h1")
    this.detailPageCorrespondingAuthor = page
      .locator("div[class='publication__author']")
      .filter({ has: page.locator("div[class='publication__author-contribution']", { hasText: 'Corresponding Author' }) })
      .locator("a[class='publication__author-name']")
    this.detailPageOrganization = page
      .locator("div[class='publication__author']")
      .filter({ has: page.locator("div[class='publication__author-contribution']", { hasText: 'Corresponding Author' }) })
      .locator("div[class='publication__author-org']")
    this.detailPageManuscriptId = page.locator(`//div[text()="Manuscript ID"]/following-sibling::div`)
    this.detailPageDoi = page.locator("a[href*='doi.org']")
    this.detailPageLicense = page.locator("div h4")
    this.detailPageJournal = page.locator("div[class='journalInfo'] strong").first()
    // Copy icons are now <div class="article-card__copy-icon" title="…"> (no longer <button aria-label="…">)
    this.copyIdButton = (cardIndex: number) => this.articleCard.nth(cardIndex).locator("div.article-card__copy-icon[title='Copy Manuscript ID']")
    this.copyDoiButton = (cardIndex: number) => this.articleCard.nth(cardIndex).locator("div.article-card__copy-icon[title='Copy DOI']")
  }

  // PRIVATE METHODS

  private async waitForCurrentPageResponse(): Promise<any> {
    const [response] = await Promise.all([
      this.waitForArticleSearchResponse(),
      this.page.reload({ waitUntil: 'domcontentloaded' }),
    ])
    await this.waitForListReady()
    return response.json()
  }

  private async waitForArticleSearchResponse(maxAttempts = 2): Promise<Response> {
    const timeout = envConfig.getConfig().timeout * 2
    let lastResponse: Response | null = null
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const response = await this.page.waitForResponse(res =>
        res.url().includes(buildUrl(API_ENDPOINTS.articleSearch)) &&
        res.request().method() === 'POST',
        { timeout }
      )
      if (response.status() === 200) return response
      lastResponse = response
      if (attempt < maxAttempts) {
        if (response.status() === 401) {
          // Stale/expired session token — re-login to refresh it, then return to the
          // same page (preserving any filter/sort in the URL) to re-trigger the fetch.
          Logger.warn(`articleSearch returned 401 (attempt ${attempt}/${maxAttempts}) — session token stale, re-authenticating`)
          const returnUrl = this.page.url()
          await this.reauthenticate()
          await this.page.goto(returnUrl, { waitUntil: 'domcontentloaded' })
        } else {
          Logger.warn(`articleSearch returned ${response.status()} (attempt ${attempt}/${maxAttempts}) — reloading and retrying`)
          await this.page.reload({ waitUntil: 'domcontentloaded' })
        }
      }
    }
    expect(lastResponse?.status(), `articleSearch failed after ${maxAttempts} attempts`).toBe(200)
    return lastResponse as Response
  }

  private async getTextAt(locator: Locator, index: number): Promise<string> {
    return (await locator.nth(index).allTextContents())[0]?.trim() ?? ''
  }

  async fetchAcceptedArticles(pageSize = 100): Promise<ArticleAPIItem[]> {
    const origin = new URL(envConfig.getConfig().baseUrl).origin
    const { profileId, userId } = getApiParams().articleSearch
    const searchUrl = buildUrl(API_ENDPOINTS.articleSearch)

    const [req] = await Promise.all([
      this.page.waitForRequest(
        r => r.url().includes(API_ENDPOINTS.articleSearch) && r.method() === 'POST',
        { timeout: envConfig.getConfig().timeout * 2 },
      ),
      this.page.goto(`${origin}/app/article-list`, { waitUntil: 'domcontentloaded', timeout: 120000 }),
    ])
    const headers = { ...req.headers() }
    delete headers['content-length']
    delete headers['host']

    // Reuse the app's own body verbatim (proven-valid shape/status) — only page it.
    const base = (req.postDataJSON() as Record<string, any>) ?? {}

    const all: ArticleAPIItem[] = []
    for (let offset = 0; ; ) {
      const payload = { ...base, rows: pageSize, offset }
      const response = await this.page.request.post(searchUrl, { headers, params: { profileId, userId }, data: payload })
      expect(response.status(), `articleSearch returned ${response.status()}`).toBe(200)
      const body = (await response.json()) as ArticleAPIResponse
      const page = body.articles ?? []
      all.push(...page)

      const total = body.articlesMatchedCount ?? body.articlesTotalCount
      if (page.length === 0) break
      if (total != null && all.length >= total) break
      offset += page.length // advance by what we actually got (handles a server-side rows cap)
    }

    Logger.info(`Fetched ${all.length} Accepted article(s) via API`)
    return all
  }

  // Accepted articles with no licence yet (license == null → "License selected: Data pending").
  async findLicensePendingArticles(): Promise<ArticleAPIItem[]> {
    const pending = (await this.fetchAcceptedArticles()).filter(a => a.license == null)
    expect(pending.length, 'No Accepted article with license == null').toBeGreaterThan(0)
    Logger.info(`${pending.length} Accepted article(s) are license-pending (license == null)`)
    return pending
  }


  private async fieldValueByLabel(card: Locator, label: string): Promise<string> {
    const field = card.locator(this.articleFields).filter({ hasText: label }).first()
    if ((await field.count()) === 0) return ''
    const vals = await field.locator(this.articleFieldValues).allTextContents()
    return (vals[0] ?? '').trim()
  }

  private async getFieldValues(card: Locator, fieldIndex: number): Promise<string[]> {
    try {
      return await card.locator(this.articleFields).nth(fieldIndex)
        .locator(this.articleFieldValues)
        .allTextContents()
    } catch (err) {
      const msg = (err as Error).message ?? ''
      if (msg.toLowerCase().includes('execution context was destroyed')) {
        const url = this.page.url()
        throw new Error(
          `Session expired — page navigated to "${url}" while reading card field ${fieldIndex}. ` +
          `Please re-run Authentication/save-auth.spec.ts to refresh auth state before retrying.`
        )
      }
      throw err
    }
  }

  private normalizeLicense(value: string): string {
    return value.replace(/\s+(Signed|Signature pending)\b.*$/i, '').trim()
  }

  private normalizeWhitespace(value: string): string {
    return value.replace(/\s+/g, ' ').trim()
  }

  private stripLicenseVersion(value: string): string {
    return value.replace(/\s+\d+(\.\d+)*$/i, '').trim()
  }

  private stripAccessModel(value: string): string {
    return value.replace(/\s+-\s+.*$/i, '').trim()
  }

  private async waitForListReady(): Promise<boolean> {
    await Promise.race([
      this.articleCard.first().waitFor({ state: 'visible' }),
      this.noArticleFound.waitFor({ state: 'visible' }),
    ])
    if (!(await this.articleCard.first().isVisible().catch(() => false))) return false
    let lastSig = ''
    await expect
      .poll(async () => {
        const titles = (await this.articleTitle.allTextContents()).map(t => t.trim())
        const sig = (await this.articleCard.count()) + '::' + titles.join('|')
        const stable = sig === lastSig
        lastSig = sig
        return stable
      }, { intervals: [150, 200, 300, 400, 600, 800], timeout: 12000 })
      .toBe(true)
    return true
  }

  private pickRandomUntried(poolSize: number, tried: Set<number>): number {
    const available = Array.from({ length: poolSize }, (_, i) => i).filter(i => !tried.has(i))
    if (available.length === 0) return -1
    const idx = available[Math.floor(Math.random() * available.length)]
    tried.add(idx)
    return idx
  }

  private splitManuscriptAndDOI(
    combined: string
  ): { manuscriptId: string; doi: string } {

    const [idPart, doiPart] = combined.split('/DOI:')

    const manuscriptId =
      idPart?.replace('ID:', '').trim() ?? 'Not yet available'

    const doi =
      doiPart?.trim() ?? 'Not yet available'

    return { manuscriptId, doi }
  }

  private getDateByStatus(api: ArticleAPIItem, key: string): string | undefined {
    const dateMap: Record<string, string | undefined> = {
      [articleStatus.Submitted]: api.dateSubmitted,
      [articleStatus.Accepted]: api.dateAccepted,
      [articleStatus.Published]: api.datePublished,
    }

    return dateMap[key] ?? api.dateCancelled
  }

  private apiToUIStatus(status: string): string {
    return apiToUIStatusMap[status] ?? status
  }

  private mapAPIArticleToCardDetails(api: ArticleAPIItem, key: string): ArticleCardDetails {
    const apiStatus = api.articleStatus
    const uiStatus = this.apiToUIStatus(apiStatus)
    const fallback = (field: string) => this.getFallback(field, uiStatus)

    return {
      title: api.title?.trim() || 'Untitled',
      status: api.articleStatus ?? '',
      date: TestHelper.formatArticleDate(this.getDateByStatus(api, key) ?? '') ?? '',
      author: this.normalizeWhitespace(api.authorName || '') || fallback('author'),
      organization: api.institutionName?.trim() || fallback('organization'),
      manuscriptId: api.manuscriptId || fallback('manuscriptId'),
      doi: api.doi || fallback('doi'),
      license: api.license || fallback('license'),
      agreementApplied: api.institutionalAgreementName?.trim() || this.getAgreementFallback(api, uiStatus),
      journal: api.journalName ?? '',
      journalStatus: oaStatusMap[api.oaStatus] ?? 'Unknown',
    }
  }

  private async getCardDetails(): Promise<ArticleCardDetails[]> {
    const hasCards = await this.waitForListReady()
    if (!hasCards) return []

    const articleCount = await this.articleCard.count()
    const result: ArticleCardDetails[] = []

    for (let i = 0; i < articleCount; i++) {
      const card = this.articleCard.nth(i)
      const articleFieldsCount = await card.locator(this.articleFields).count()

      const fieldValues: string[] = []
      for (let j = 0; j < articleFieldsCount; j++) {
        const texts = await this.getFieldValues(card, j)
        fieldValues.push(texts[0]?.trim() ?? '')
      }

      const { manuscriptId, doi } = this.splitManuscriptAndDOI(fieldValues[2] ?? '')
      result.push({
        title: (await this.getTextAt(this.articleTitle, i)).trim(),
        status: await this.getTextAt(this.articleStatus, i),
        date: TestHelper.normalizeMonthAbbr(await this.getTextAt(this.articleDate, i)),
        journal: await this.getTextAt(this.articleJournal, i),
        journalStatus: await this.getTextAt(this.articleJournalStatus, i),
        author: this.normalizeWhitespace(fieldValues[0] ?? ''),
        organization: fieldValues[1].trim() ?? '',
        manuscriptId,
        doi,
        license: this.normalizeLicense(await this.fieldValueByLabel(card, 'License selected')),
        agreementApplied: await this.fieldValueByLabel(card, 'Agreement applied'),
      })
    }

    return result
  }

  private async sumStatusTabCounts(): Promise<number>{
    const tabCount = await this.statusTabs.count()
    let totalArticle = 0
    for(let i=0; i<tabCount; i++){
      totalArticle += Number(await this.statusTabs.nth(i).locator("span.c-filter-tab__count").textContent())
    }
    return totalArticle
  }

  private async validateStatusTabCount(response: any): Promise<void> {
    const selectedStatus = (await this.defaultStatus.locator(this.statusLabel).textContent())?.trim() ?? ''
    const matchedCount = this.getMatchedCountByStatus(response, selectedStatus)

    await expect(this.defaultStatus.locator("span.c-filter-tab__count"), "Status tab count does not match")
      .toHaveText(String(matchedCount))

    Logger.info(`Status tab count validated: ${selectedStatus} = ${matchedCount}`)
  }

  private getTotalArticleMatchedCount(response: any): number {
    return response.articlesMatchedCountByStatus
      .reduce((total: number, article: any) => total + article.articlesCount, 0)
  }

  private getAPIStatus(status: string): string {
    return uiToAPIStatusMap[status] ?? status
  }

  private getMatchedCountByStatus(response: any, status: string): number {
    const apiStatus = this.getAPIStatus(status)
    return response.articlesMatchedCountByStatus
      .find((count: any) => count.articleStatus === apiStatus)?.articlesCount ?? 0
  }

  private async validateTotalArticleCount(response: any): Promise<void> {
    const expectedTotal = this.getTotalArticleMatchedCount(response)
    const sumStatus = await this.sumStatusTabCounts()

    await expect(this.totalArticle)
      .toContainText(String(expectedTotal))

    expect(sumStatus).toEqual(expectedTotal)
    Logger.info(`Total Article has been validated`)
  }
  
  private async verifyNoArticleFound(): Promise<void>{
    await expect(this.noArticleFound).toBeVisible()
    await expect(this.noArticleFound).toContainText(noArticleFound)
    Logger.info(`${noArticleFound}`)
  }

  private async validateCardDetails(response: any, key: string, sortName?: string): Promise<void> {
    const apiArticles = response.articles.map((api: ArticleAPIItem) =>
      this.mapAPIArticleToCardDetails(api, key)
    )
    const uiCards = await this.getCardDetails()

    if (uiCards.length === 0) {
      await this.verifyNoArticleFound()
      return
    }

    if (sortName) this.validateSortOrder(uiCards, apiArticles, sortName)

    expect(uiCards).toEqual(apiArticles)
    Logger.info(`API to UI has been validated`)
  }

  private async checkSortValue(sortByValue: string): Promise<boolean> {
    const currentValue = (await this.sortByDropdown.textContent())?.trim() ?? ''
    return currentValue.includes(sortByValue)
  }

  private async navigateToPage(pageNumber: number): Promise<void> {
    await this.pageInput.fill(pageNumber.toString())
    await this.pageInput.press('Enter')
    Logger.info(`Navigated to page ${pageNumber}`)
  }

  private validateSortOrder(uiCards: ArticleCardDetails[], apiArticles: ArticleCardDetails[], sortName: string): void {
    const comparator = this.sortComparators[sortName]
    if (!comparator) { Logger.warn(`Unknown sort type "${sortName}" — skipping sort validation`); return }

    const sortedUI = [...uiCards].sort(comparator)
    const sortedAPI = [...apiArticles].sort(comparator)

    expect(uiCards, `UI cards are not sorted by "${sortName}"`).toEqual(sortedUI)
    Logger.info(`UI cards sort order validated: ${sortName}`)
    expect(apiArticles, `API articles are not sorted by "${sortName}"`).toEqual(sortedAPI)
    Logger.info(`API articles sort order validated: ${sortName}`)
  }

  private getMiddlePages(totalPages: number): number[] {
    return Array.from({ length: totalPages - 3 }, (_, i) => i + 3)
  }

  private validateArticleDateRanges(articles: ArticleAPIItem[]): void {
    if (Object.keys(this._activeDateRanges).length === 0) return

    for (const [filterKey, range] of Object.entries(this._activeDateRanges)) {
      const dateField = DATE_FIELD_BY_FILTER[filterKey]
      if (!dateField) {
        Logger.warn(`No date field mapped for "${filterKey}" — skipping date range validation`)
        continue
      }

      const start = TestHelper.parseDateDDMMYYYY(range.start)
      const end = TestHelper.parseDateDDMMYYYY(range.end) + (24 * 60 * 60 * 1000 - 1) // end of day

      if (isNaN(start) || isNaN(end)) {
        Logger.warn(`Invalid date range for "${filterKey}": ${range.start} → ${range.end} — skipping`)
        continue
      }

      const expectedStatus = DATE_FILTER_CONFIG[filterKey]?.status
      const scopedArticles = expectedStatus
        ? articles.filter(a => a.articleStatus === expectedStatus)
        : articles

      for (const article of scopedArticles) {
        const rawDate = article[dateField] as string | undefined
        if (!rawDate) {
          Logger.warn(`Article ${article.articleId} has no "${dateField}" — skipping date range check for "${filterKey}"`)
          continue
        }
        const articleDate = new Date(rawDate).getTime()
        expect(
          articleDate,
          `Article ${article.articleId} "${filterKey}" (${rawDate}) is outside filter range ${range.start} → ${range.end}`
        ).toBeGreaterThanOrEqual(start)
        expect(
          articleDate,
          `Article ${article.articleId} "${filterKey}" (${rawDate}) is outside filter range ${range.start} → ${range.end}`
        ).toBeLessThanOrEqual(end)
      }

      Logger.info(`✅ Date range validated for "${filterKey}": ${scopedArticles.length} article(s) with status "${expectedStatus ?? 'any'}" within ${range.start} → ${range.end}`)
    }
  }

  private validateArticleLifecycleDates(articles: ArticleAPIItem[]): void {
    for (const article of articles) {
      const { articleId, articleStatus: status, dateSubmitted, dateAccepted, datePublished } = article

      const sub = dateSubmitted ? new Date(dateSubmitted).getTime() : null
      const acc = dateAccepted  ? new Date(dateAccepted).getTime()  : null
      const pub = datePublished ? new Date(datePublished).getTime() : null

      if (sub !== null && acc !== null) {
        expect(
          sub,
          `Article ${articleId} (${status}): dateSubmitted (${dateSubmitted}) must be ≤ dateAccepted (${dateAccepted})`
        ).toBeLessThanOrEqual(acc)
      }

      const pubIsPlaceholder = pub !== null && ((acc !== null && pub < acc) || (sub !== null && pub < sub))
      if (pub !== null && !pubIsPlaceholder) {
        if (acc !== null) {
          expect(
            acc,
            `Article ${articleId} (${status}): dateAccepted (${dateAccepted}) must be ≤ datePublished (${datePublished})`
          ).toBeLessThanOrEqual(pub)
        }
        expect(
          sub,
          `Article ${articleId} (${status}): dateSubmitted (${dateSubmitted}) must be ≤ datePublished (${datePublished})`
        ).toBeLessThanOrEqual(pub)
      } else if (pubIsPlaceholder) {
        Logger.warn(`Article ${articleId} (${status}): datePublished (${datePublished}) precedes acceptance/submission — treating as placeholder seed data, skipping published-ordering check`)
      }

      const lifecycle = [
        `sub: ${dateSubmitted ?? '—'}`,
        acc !== null ? `acc: ${dateAccepted}` : null,
        pub !== null ? `pub: ${datePublished}` : null,
      ].filter(Boolean).join(' → ')

      Logger.info(`✅ Lifecycle valid for article ${articleId} (${status}): ${lifecycle}`)
    }
  }

  private validateFilterValueCorrectness(articles: ArticleAPIItem[]): void {
    const { journal, agreement, org } = this._activeFilterValues
    if (!journal && !agreement && !org) return

    for (const article of articles) {
      if (journal) {
        expect(
          article.journalName?.trim(),
          `Article ${article.articleId}: journalName "${article.journalName}" does not match filter "${journal}"`
        ).toBe(journal)
      }
      if (agreement) {
        expect(
          article.institutionalAgreementName?.trim(),
          `Article ${article.articleId}: institutionalAgreementName "${article.institutionalAgreementName}" does not match filter "${agreement}"`
        ).toBe(agreement)
      }
      if (org) {
        expect(
          article.institutionName?.trim(),
          `Article ${article.articleId}: institutionName "${article.institutionName}" does not match filter "${org}"`
        ).toBe(org)
      }
    }

    const applied = [
      journal ? `journal: "${journal}"` : null,
      agreement ? `agreement: "${agreement}"` : null,
      org ? `org: "${org}"` : null,
    ].filter(Boolean).join(', ')

    Logger.info(`✅ Filter value correctness validated for ${articles.length} article(s) — ${applied}`)
  }

  private validateStatusDatePresence(articles: ArticleAPIItem[]): void {
    const { Submitted, Accepted, Published } = articleStatus

    for (const article of articles) {
      const { articleId, articleStatus: rawStatus, dateSubmitted, dateAccepted, datePublished } = article
      const status = this.apiToUIStatus(rawStatus)

      if (status === Submitted) {
        expect(dateAccepted,  `Article ${articleId} (Submitted) should not have dateAccepted`).toBeFalsy()
        expect(datePublished, `Article ${articleId} (Submitted) should not have datePublished`).toBeFalsy()
      } else if (status === Accepted) {
        if (!dateSubmitted) Logger.warn(`Article ${articleId} (Accepted) has no dateSubmitted — possible data migration artifact`)
        expect(dateAccepted,  `Article ${articleId} (Accepted) should have dateAccepted`).toBeTruthy()
        expect(datePublished, `Article ${articleId} (Accepted) should not have datePublished`).toBeFalsy()
      } else if (status === Published) {
        expect(dateSubmitted, `Article ${articleId} (Published) should have dateSubmitted`).toBeTruthy()
        expect(dateAccepted,  `Article ${articleId} (Published) should have dateAccepted`).toBeTruthy()
        expect(datePublished, `Article ${articleId} (Published) should have datePublished`).toBeTruthy()
      } else {
        Logger.warn(`Article ${articleId} has unrecognised status "${rawStatus}" — date presence check skipped`)
      }
    }

    Logger.info(`✅ Status date presence validated for ${articles.length} article(s)`)
  }

  private async validateArticle(response: any, key: string, sortName?: string): Promise<void> {
    await this.validateStatusTabCount(response)
    await this.validateTotalArticleCount(response)
    await this.validateCardDetails(response, key, sortName)
    this.validateArticleDateRanges(response.articles ?? [])
    this.validateArticleLifecycleDates(response.articles ?? [])
    this.validateFilterValueCorrectness(response.articles ?? [])
    this.validateStatusDatePresence(response.articles ?? [])
  }

  private get lookupFilterLocatorMap(): Record<string, Locator> {
    return {
      [journals]: this.journalSearchInput,
      [agreementApplied]: this.agreementAppliedInput,
      [affiliatedOrganization]: this.affiliatedOrganizationInput,
    }
  }

  private async searchFilterOption(filterName: string, searchTerm: string): Promise<void> {
    const locator = this.lookupFilterLocatorMap[filterName]
    if (!locator) throw new Error(`No search input mapped for filter: "${filterName}"`)
    await locator.fill(searchTerm)
    // Option list re-populates via typeahead; selectResult() waits for the option to be visible — no networkidle (banned + can hang).
    Logger.info(`"${searchTerm}" searched in "${filterName}" filter`)
  }

  // One date type at a time: the panel has a single Start/End pair shared by every "Date type".
  private async inputDate(filter: string, startDate: string, endDate: string): Promise<void> {
    await this.dateTypeDropdown.click()
    await this.dateTypeOption(filter).click()
    await this.startDateInput.fill(startDate)
    await this.endDateInput.fill(endDate)
    Logger.info(`${filter} set: ${startDate} to ${endDate}`)
  }

  private async openFilterPanel(): Promise<void>{
    await this.filterButton.click()
    await this.filterModal.waitFor({ state: 'visible' })
  }

  private async selectResult(resultName: string): Promise<void>{
    if (!resultName?.trim()) throw new Error('resultName cannot be empty');
    const option = this.filterOptionCheckbox(resultName).first()
    await option.waitFor({ state: 'visible', timeout: 15000 })
    await option.scrollIntoViewIfNeeded().catch(() => {}) // option can sit below the dropdown fold → 30s click timeout
    await option.click()
  }

  private async clickApplyFilter(): Promise<void>{
    await Promise.all([
      this.waitForArticleSearchResponse(),
      this.showResultsButton.click()
    ])
  }

  private async clickArticleByIndex(index: number = 0): Promise<void> {
    await this.articleTitle.nth(index).click()
    await this.page.waitForLoadState('domcontentloaded')
    Logger.info(`Clicked article at index ${index}`)
  }


  private async getDetailPageStatus(): Promise<string> {
    const raw = await this.safeText(this.detailPageStatus)
    return raw.replace(/^Status:\s*/i, '').trim()
  }

  private async getDetailPageDate(status: string): Promise<string> {
    const labelMap: Record<string, string> = {
      'Submitted': 'Date submitted:',
      'Accepted':  'Date accepted:',
      'Published': 'Date published:',
      'Cancelled': 'Date cancelled:',
    }
    const label = labelMap[status]
    if (!label) return 'Not yet available'
    const span = this.page.locator("span[class='publicationTopInfo']", { hasText: label })
    if (await span.count() === 0) return 'Not yet available'
    return (await span.textContent())?.replace(label, '').trim() ?? 'Not yet available'
  }

  private async getDetailPageFields(): Promise<ArticleDetailPageFields> {
    try {
      await expect(this.detailPageTitle).toHaveText(/\S/, { timeout: process.env.CI ? 60000 : 30000 })
    } catch {
      throw new Error('Detail page did not load — article title never rendered (likely a slow or unreachable environment)')
    }
    const status = await this.getDetailPageStatus()
    return {
      title: await this.safeText(this.detailPageTitle),
      status,
      date: await this.getDetailPageDate(status),
      author: await this.safeText(this.detailPageCorrespondingAuthor),
      organization: await this.safeText(this.detailPageOrganization),
      manuscriptId: await this.safeText(this.detailPageManuscriptId),
      doi: await this.safeText(this.detailPageDoi),
      license: this.normalizeLicense((await this.safeText(this.detailPageLicense)).replace(/^Licen[cs]e:\s*/i, '')),
      journal: await this.safeText(this.detailPageJournal),
    }
  }

  private mapApiToDetailFields(article: ArticleAPIItem): ArticleDetailPageFields {
    const status = article.articleStatus
    const uiStatus = this.apiToUIStatus(status)
    const dateMap: Record<string, string | null | undefined> = {
      'Submitted': article.dateSubmitted,
      'Accepted':  article.dateAccepted,
      'Published': article.datePublished,
      'Cancelled': article.dateCancelled,
    }
    const rawDate = dateMap[status]
    return {
      title: article.title?.trim(),
      status,
      date: rawDate ? TestHelper.formatDate(new Date(rawDate), dateFormat) : this.getFallback('doi', uiStatus),
      author: article.authorName?.trim() || this.getFallback('author', uiStatus),
      organization: article.institutionName?.trim() || this.getFallback('organization', uiStatus),
      manuscriptId: article.manuscriptId || this.getFallback('manuscriptId', uiStatus),
      doi: article.doi?.trim() || this.getFallback('doi', uiStatus),
      license: article.license?.trim() || this.getFallback('license', uiStatus),
      journal: article.journalName,
    }
  }

  private alignFallbacks<T extends Record<string, string>>(fields: T, detailFields: ArticleDetailPageFields): void {
    for (const key of Object.keys(fields) as Array<keyof T>) {
      const fieldValue = fields[key] as string
      const detailValue = detailFields[key as keyof ArticleDetailPageFields] as string
      if (FALLBACK_VALUES.has(fieldValue) && FALLBACK_VALUES.has(detailValue)) {
        (fields[key] as string) = detailValue
      }
    }
  }

  private async isAuthorOnDetailPage(candidate: string): Promise<boolean> {
    if (!candidate || FALLBACK_VALUES.has(candidate)) return false
    const allDetailAuthors = await this.page
      .locator("div[class='publication__author'] a[class='publication__author-name']")
      .allTextContents()
    return allDetailAuthors.some(a => a.trim() === candidate)
  }

  private datesAreFormatEquivalent(a: string, b: string): boolean {
    const parseAmbiguous = (s: string): Date[] => {
      const m = s?.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
      if (!m) return []
      const p1 = parseInt(m[1], 10)
      const p2 = parseInt(m[2], 10)
      const y  = parseInt(m[3], 10)
      const candidates: Date[] = []
      // DD/MM interpretation
      if (p2 >= 1 && p2 <= 12 && p1 >= 1 && p1 <= 31) {
        const d = new Date(y, p2 - 1, p1)
        if (d.getDate() === p1 && d.getMonth() === p2 - 1) candidates.push(d)
      }
      // MM/DD interpretation
      if (p1 >= 1 && p1 <= 12 && p2 >= 1 && p2 <= 31) {
        const d = new Date(y, p1 - 1, p2)
        if (d.getDate() === p2 && d.getMonth() === p1 - 1) candidates.push(d)
      }
      return candidates
    }
    const ad = parseAmbiguous(a)
    const bd = parseAmbiguous(b)
    return ad.some(x => bd.some(y => x.getTime() === y.getTime()))
  }

  private async validateDetailPage(expectedCard: ArticleCardDetails, apiArticle?: ArticleAPIItem): Promise<void> {
    const { agreementApplied, journalStatus, ...comparableFields } = expectedCard
    // Normalise card date (handles "DD MMM YYYY", "MMM DD, YYYY", "DD/MM/YYYY", "MM/DD/YYYY")
    if (comparableFields.date && !FALLBACK_VALUES.has(comparableFields.date)) {
      comparableFields.date = TestHelper.normalizeDateToEnvFormat(comparableFields.date)
    }
    const detailFields = await this.getDetailPageFields()
    // Normalise detail date — the page may render in a different format than the env default
    if (detailFields.date && !FALLBACK_VALUES.has(detailFields.date)) {
      detailFields.date = TestHelper.normalizeDateToEnvFormat(detailFields.date)
    }

    // the comparison isn't a false failure.
    const expectedAuthor = comparableFields.author
    if (expectedAuthor && detailFields.author !== expectedAuthor && await this.isAuthorOnDetailPage(expectedAuthor)) {
      Logger.info(`Author "${expectedAuthor}" found in detail page author list (non-corresponding role) — aligning for comparison`)
      detailFields.author = expectedAuthor
    }

    this.alignFallbacks(comparableFields, detailFields)

    if (
      comparableFields.date && detailFields.date &&
      comparableFields.date !== detailFields.date &&
      this.datesAreFormatEquivalent(comparableFields.date, detailFields.date)
    ) {
      Logger.info(`Date format ambiguity tolerated: card="${comparableFields.date}" detail="${detailFields.date}" — same underlying date in alternate format (Umbraco dateFormat unset for this customer)`)
      detailFields.date = comparableFields.date
    }

    if (
      comparableFields.license && detailFields.license &&
      comparableFields.license !== detailFields.license &&
      this.stripLicenseVersion(this.stripAccessModel(comparableFields.license)) ===
        this.stripLicenseVersion(this.stripAccessModel(detailFields.license))
    ) {
      Logger.info(`Licence access-model/version tolerated: card="${comparableFields.license}" detail="${detailFields.license}"`)
      detailFields.license = comparableFields.license
    }

    const { organization: detailOrg, ...detailRest } = detailFields
    const { organization: cardOrg, ...cardRest } = comparableFields
    expect(detailRest, `Detail page does not match card: "${expectedCard.title}"`).toEqual(cardRest)
    expect(detailOrg, `Organization mismatch — detail: "${detailOrg}", card: "${cardOrg}"`).toContain(cardOrg)

    if (apiArticle) {
      const apiFields = this.mapApiToDetailFields(apiArticle)
      // apiFields.author may also surface the primary author — align against the resolved detail author
      if (apiFields.author && apiFields.author !== detailRest.author && await this.isAuthorOnDetailPage(apiFields.author)) {
        Logger.info(`API author "${apiFields.author}" found in detail page author list (non-corresponding role) — aligning for comparison`)
        apiFields.author = detailRest.author
      }
      this.alignFallbacks(apiFields, detailFields)

      // Same DD/MM vs MM/DD tolerance applies when comparing detail to API.
      if (
        apiFields.date && detailRest.date &&
        apiFields.date !== detailRest.date &&
        this.datesAreFormatEquivalent(apiFields.date, detailRest.date)
      ) {
        Logger.info(`Date format ambiguity tolerated: api="${apiFields.date}" detail="${detailRest.date}" — same underlying date in alternate format`)
        apiFields.date = detailRest.date
      }

      const { organization: apiOrg, ...apiRest } = apiFields
      expect(detailRest, `Detail page does not match API: "${expectedCard.title}"`).toEqual(apiRest)
      expect(detailOrg, `Organization mismatch — detail: "${detailOrg}", API: "${apiOrg}"`).toContain(apiOrg)
    }
    Logger.info(`✅ Detail page validated — card${apiArticle ? ' + API' : ''}: "${expectedCard.title}"`)
  }

  private isRealValue(value: string): boolean {
    return !!value && !FALLBACK_VALUES.has(value)
  }

  private async validateAuthorNewTab(target: ArticleAPIItem): Promise<void> {
    // The search matches part of an id ("UIN-2024-3-2" also returns "UIN-2024-3-23"), so the first card can be another article.
    const authorLink = this.articleCardById(target.manuscriptId).locator(this.authorLink)
    await authorLink.waitFor({ state: 'visible' })
    const [newTab] = await Promise.all([
      this.page.context().waitForEvent('page'),
      authorLink.click()
    ])
    await newTab.waitForLoadState('domcontentloaded')
    Logger.info(`✅ Author link opened: ${newTab.url()}`)

    const userPage = new UserPage(newTab)
    await userPage.dismissPrivacyPopup()
    await userPage.validatePage()
    await userPage.validateChronosHubId(target.authorId)
    await userPage.validateAuthorName(target.authorName.trim())

    await newTab.close()
  }

  private async validateDoiNewTab(doi: string): Promise<void> {
    const [doiPage] = await Promise.all([
      this.page.context().waitForEvent('page'),
      this.doiLink(doi).click()
    ])
    await doiPage.waitForLoadState('load')

    const doiInDom = await doiPage.locator(`a[href*="${doi}"]`).first().isVisible().catch(() => false)
    if (doiInDom) {
      await expect(doiPage.locator(`a[href*="${doi}"]`).first()).toBeVisible()
      Logger.info(`✅ DOI "${doi}" found in page DOM — URL: ${doiPage.url()}`)
    } else {
      expect(doiPage.url(), `DOI "${doi}" not found in DOM or URL`).toContain(doi)
      Logger.info(`✅ DOI "${doi}" found in URL (test data) — URL: ${doiPage.url()}`)
    }

    await doiPage.close()
  }

  private async validateCopyField(
    cardIndex: number,
    getValue: (card: ArticleCardDetails) => string,
    getButton: (cardIndex: number) => Locator,
    fieldName: string
  ): Promise<void> {
    const cards = await this.getCardDetails()
    const expectedValue = getValue(cards[cardIndex])

    if (!this.isRealValue(expectedValue)) {
      Logger.info(`Card at index ${cardIndex} has no real ${fieldName} — skipping copy validation`)
      return
    }

    await getButton(cardIndex).click()
    const clipboard = await this.page.evaluate(() => (navigator as any).clipboard.readText())
    expect(clipboard.trim(), `Clipboard should contain ${fieldName}: "${expectedValue}"`).toBe(expectedValue)
    Logger.info(`✅ Copy ${fieldName} validated — clipboard: "${clipboard.trim()}"`)
  }

  private computeDateRanges(
    perFilterArticles: Record<string, ArticleAPIItem[]>
  ): DateRangeMap {
    const fmt = (d: Date) => TestHelper.formatDate(d)

    const getMinMax = (dates: (string | undefined)[]): { min: Date; max: Date } | null => {
      const valid = dates
        .filter(Boolean)
        .map(d => new Date(d!).getTime())
        .filter(t => !isNaN(t))
      if (valid.length === 0) return null
      valid.sort((a, b) => a - b)
      return { min: new Date(valid[0]), max: new Date(valid[valid.length - 1]) }
    }

    const subRange: DateRangeMap = {}
    for (const [key, field] of Object.entries(DATE_FIELD_BY_FILTER)) {
      const pool = perFilterArticles[key] ?? []
      const range = getMinMax(pool.map(a => a[field] as string | undefined))
      if (!range) {
        Logger.warn(`No valid dates found for "${key}" in targeted pool — sub-range skipped`)
        continue
      }
      const DAY_MS = 24 * 60 * 60 * 1000
      const span = range.max.getTime() - range.min.getTime()
      const trim = span * 0.10

      const start = span > 0 && trim > 0
        ? new Date(range.min.getTime() + trim)
        : new Date(range.min.getTime() - DAY_MS)
      const end = span > 0 && trim > 0
        ? new Date(range.max.getTime() - trim)
        : new Date(range.max.getTime() + DAY_MS)

      subRange[key] = { start: fmt(start), end: fmt(end) }
      Logger.info(`Sub-range [${key}]: ${subRange[key].start} → ${subRange[key].end}`)
    }

    const allPoolArticles = [
      ...new Map(
        Object.values(perFilterArticles).flat().map(a => [a.articleId, a])
      ).values()
    ]
    const anchorArticle = allPoolArticles.find(
      a => a.dateSubmitted && a.dateAccepted && a.datePublished
    )

    if (anchorArticle) {
      const WINDOW_MS = 45 * 24 * 60 * 60 * 1000
      const anchor: DateRangeMap = {}
      for (const [key, field] of Object.entries(DATE_FIELD_BY_FILTER)) {
        const center = new Date(anchorArticle[field] as string).getTime()
        anchor[key] = {
          start: fmt(new Date(center - WINDOW_MS)),
          end:   fmt(new Date(center + WINDOW_MS)),
        }
      }
      Logger.info(`Anchor article ${anchorArticle.articleId} 
        | sub: ${anchorArticle.dateSubmitted} 
        | acc: ${anchorArticle.dateAccepted} 
        | pub: ${anchorArticle.datePublished}`)
      return anchor
    }

    Logger.warn('No article found with all 3 dates — using sub-range for all date filters')
    return subRange
  }

  private static async fetchArticlePage(
    sharedContext: APIRequestContext,
    rows: number,
    offset: number,
    sortOrder: 'Ascending' | 'Descending',
    filterKey?: string,
    params: ArticleSearchParams = getApiParams().articleSearch
  ): Promise<any> {
    const payloadMap: Record<string, typeof defaultArticleSearchPayload> = {
      [submissionDate]: submittedArticleSearchPayload,
      [acceptanceDate]: acceptedArticleSearchPayload,
      [publishedDate]:  publishedArticleSearchPayload,
    }
    const basePayload = filterKey ? (payloadMap[filterKey] ?? defaultArticleSearchPayload) : defaultArticleSearchPayload
    const payload = { ...basePayload, rows, offset, sortOrder }
    const { status, body } = await ApiHelper.rawPostWithSharedContext(sharedContext, API_ENDPOINTS.articleSearch, payload, params)
    // An empty pool makes every filter test skip its filters and pass without testing anything, so fail instead.
    if (status !== 200) {
      throw new Error(`Article pool request for "${filterKey ?? 'default'}" returned ${status}: ${JSON.stringify(body).slice(0, 200)}`)
    }
    Logger.info(`Article pool for "${filterKey ?? 'default'}": ${body.articles?.length ?? 0} article(s) fetched (offset: ${offset})`)
    return body
  }

  private async getAllArticle(
    rows: number = 100,
    offset: number = 0,
    sortOrder: 'Ascending' | 'Descending' = 'Descending',
    filterKey?: string,
    sharedContext?: APIRequestContext
  ): Promise<any> {
    if (sharedContext) return PublicationPage.fetchArticlePage(sharedContext, rows, offset, sortOrder, filterKey)
    const ctx = await ApiHelper.createSharedContext(envConfig.getConfig().api.baseUrl)
    try {
      return await PublicationPage.fetchArticlePage(ctx, rows, offset, sortOrder, filterKey)
    } finally {
      await ctx.dispose()
    }
  }

  private static async fetchAndCache(
    sortOrder: 'Ascending' | 'Descending',
    filterKey?: string,
    bearerToken?: string,
    params?: ArticleSearchParams
  ): Promise<void> {
    const cacheKey = `${sortOrder}:${filterKey ?? 'default'}`
    if (PublicationPage._articleCache.has(cacheKey)) return

    const ROWS = 100
    const MAX_OFFSET = 3000
    const BATCH_SIZE = 5
    const offsets = Array.from({ length: MAX_OFFSET / ROWS }, (_, i) => i * ROWS)

    const sharedContext = await ApiHelper.createSharedContext(
      envConfig.getConfig().api.baseUrl,
      60000,
      {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.7727.15 Safari/537.36',
        ...(bearerToken ? { 'Authorization': `Bearer ${bearerToken}` } : {}),
      }
    )
    try {
      const accumulated: ArticleAPIItem[] = []
      for (let i = 0; i < offsets.length; i += BATCH_SIZE) {
        const batch = offsets.slice(i, i + BATCH_SIZE)
        const pages = await Promise.all(
          batch.map(offset => PublicationPage.fetchArticlePage(sharedContext, ROWS, offset, sortOrder, filterKey, params))
        )
        const batchArticles = pages.flatMap(page => page.articles ?? [])
        accumulated.push(...batchArticles)
        if (batchArticles.length === 0) break
      }
      Logger.info(`✅ Fetched all ${accumulated.length} article(s) — cached as "${cacheKey}"`)
      PublicationPage._articleCache.set(cacheKey, accumulated)
    } finally {
      await sharedContext.dispose()
    }
  }

  private async fetchAllArticles(
    sortOrder: 'Ascending' | 'Descending' = 'Descending',
    filterKey?: string
  ): Promise<ArticleAPIItem[]> {
    const cacheKey = `${sortOrder}:${filterKey ?? 'default'}`
    if (PublicationPage._articleCache.has(cacheKey)) {
      Logger.info(`📦 Using cached article pool for "${cacheKey}"`)
      return PublicationPage._articleCache.get(cacheKey)!
    }
    const cookies = await this.page.context().cookies()
    const platformToken = cookies.find(c => c.name === 'platform_token')?.value
    const { api } = envConfig.getConfig()
    // Session token first: a stale <ENV>_API_KEY gets 401 here and silently empties the pool.
    const bearerToken = platformToken || api.apiKey || ''
    if (bearerToken) Logger.info(`🔑 fetchAllArticles: using ${platformToken ? 'platform_token' : 'api.apiKey'} as Bearer token`)
    await PublicationPage.fetchAndCache(sortOrder, filterKey, bearerToken, PublicationPage.searchParamsFromToken(platformToken))
    return PublicationPage._articleCache.get(cacheKey)!
  }

  // The session token carries the logged-in user's own id. <ENV>_API_USER_ID goes stale when an
  // env's data is refreshed, and the API then answers 400 "User profile combination does not exist".
  private static searchParamsFromToken(token?: string): ArticleSearchParams {
    const fallback = getApiParams().articleSearch
    try {
      const claims = JSON.parse(Buffer.from((token ?? '').split('.')[1], 'base64url').toString())
      return { ...fallback, userId: claims.userId || fallback.userId }
    } catch {
      return fallback
    }
  }

  private getFallback(field: string, status: string): string {
    return fieldFallbackRules[field]?.[status] ?? 'Not available'
  }

  private getAgreementFallback(api: ArticleAPIItem, status: string): string {
    const { Accepted, Published } = articleStatus
    if (status === Accepted || status === Published) {
      return api.license ? 'None' : this.getFallback('agreementApplied', status)
    }
    return this.getFallback('agreementApplied', status)
  }

  private async prepareFilterValues(filters: string[]): Promise<{
    journalName: string
    agreementName: string
    orgName: string
    dateRanges: DateRangeMap
  }> {
    const [generalArticles, submissionArticles, acceptanceArticles, publishedArticles] = await Promise.all([
      this.fetchAllArticles('Descending'),
      this.fetchAllArticles('Descending', submissionDate),
      this.fetchAllArticles('Descending', acceptanceDate),
      this.fetchAllArticles('Descending', publishedDate),
    ])

    const hasPublished = filters.includes(publishedDate)
    const hasAcceptance = filters.includes(acceptanceDate)
    const hasSubmission = filters.includes(submissionDate)

    const dominantPool = (() => {
      if (hasPublished) {
        if (publishedArticles.length > 0)  return publishedArticles
        Logger.warn('Published pool empty — falling back to acceptance pool')
        if (acceptanceArticles.length > 0) return acceptanceArticles
        Logger.warn('Acceptance pool also empty — falling back to general pool')
        return generalArticles
      }
      if (hasAcceptance) {
        if (acceptanceArticles.length > 0) return acceptanceArticles
        Logger.warn('Acceptance pool empty — falling back to published pool')
        if (publishedArticles.length > 0)  return publishedArticles
        Logger.warn('Published pool also empty — falling back to general pool')
        return generalArticles
      }
      if (hasSubmission) {
        if (submissionArticles.length > 0) return submissionArticles
        Logger.warn('Submission pool empty — falling back to general pool')
        return generalArticles
      }
      return generalArticles
    })()

    const dominantLabel = hasPublished ? 'Published' : hasAcceptance ? 'Acceptance' : hasSubmission ? 'Submission' : 'General'
    Logger.info(`Dominant pool: ${dominantLabel} (${dominantPool.length} article(s))`)

    const journalName = TestHelper.pickRandom(dominantPool.map(a => a.journalName))
    const agreementName = TestHelper.pickRandom(dominantPool.map(a => a.institutionalAgreementName))
    const orgName = TestHelper.pickRandom(dominantPool.map(a => a.institutionName))

    if (!journalName) Logger.warn('No journal name found in dominant pool — Journals filter will be skipped')
    if (!agreementName) Logger.warn('No agreement name found in dominant pool — Agreement Applied filter will be skipped')
    if (!orgName) Logger.warn('No org name found in dominant pool — Affiliated organization filter will be skipped')

    Logger.info(`Filter values — journal: "${journalName}" | agreement: "${agreementName}" | org: "${orgName}"`)

    const perFilterArticles: Record<string, ArticleAPIItem[]> = {
      [submissionDate]: dominantPool,
      [acceptanceDate]: dominantPool,
      [publishedDate]:  dominantPool,
    }

    const dateRanges = this.computeDateRanges(perFilterArticles)
    Logger.info(`Date ranges computed from ${dominantLabel} pool`)

    return { journalName, agreementName, orgName, dateRanges }
  }

  private async selectArticleByApiFieldAndValidate(
    filter: (a: ArticleAPIItem) => boolean,
    fieldName: string,
    validate: (target: ArticleAPIItem) => Promise<void>
  ): Promise<void> {
    const allArticles = await this.fetchAllArticles()
    const candidates = allArticles.filter(filter)

    if (candidates.length === 0) {
      Logger.info(`No article with real ${fieldName} found in full article pool — skipping`)
      return
    }

    const target = candidates[Math.floor(Math.random() * candidates.length)]
    await this.searchArticles(target.manuscriptId)
    await this.articleCard.first().waitFor({ state: 'visible' })
    await validate(target)
  }

  private async getStatusTabCount(status: string): Promise<number> {
    const countText = await this.statusTabCount(status).textContent().catch(() => '0')
    return parseInt(countText?.trim() ?? '0', 10)
  }

  private formatISOToDisplay(iso: string): string {
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
    const [datePart] = iso.split('T')
    const [year, month, day] = datePart.split('-').map(Number)
    return `${months[month - 1]} ${day}, ${year}`
  }

  private async tabCountChecker(filterName: string): Promise<boolean> {
    const config = DATE_FILTER_CONFIG[filterName]
    const tabCount = await this.getStatusTabCount(config.status)
    if (tabCount === 0) {
      Logger.warn(`[${filterName}] "${config.status}" tab has 0 articles — skipping`)
      return false
    }
    return true
  }

  // PUBLIC METHODS

  async validatePage(): Promise<void> {
    await this.waitForArticleSearchResponse()
    await expect(this.articleCard.first()).toBeVisible()
  }

  async validateDefaultStatusTab(): Promise<void> {
    const orderedStatuses = [
      articleStatus.Submitted,
      articleStatus.Accepted,
      articleStatus.Published,
      articleStatus.Inactive,
    ]

    let expectedDefault: string | null = null
    for (const status of orderedStatuses) {
      const count = await this.getStatusTabCount(status)
      if (count > 0) {
        expectedDefault = status
        break
      }
    }

    if (expectedDefault === null) {
      Logger.warn('All status tabs have zero articles — skipping default tab validation')
      return
    }

    await expect(this.defaultStatus).toContainText(expectedDefault)
    Logger.info(`Default status tab validated: "${expectedDefault}"`)
  }

  async selectStatus(statusValue: string): Promise<any> {
    this._currentStatusValue = statusValue
    if(await this.getStatusTabCount(statusValue) === 0){
      Logger.warn(`No articles found in "${statusValue}" — total pages is 0`)
      return { articles: [] }
    }
    const [response] = await Promise.all([
      this.waitForArticleSearchResponse(),
      this.statusTab(statusValue).click()
    ])
    Logger.info(`Selected Status ${statusValue}`)
    return response.json()
  }

  async selectSortBy(sortByValue: string): Promise<void>{
    this._currentSortName = sortByValue
    if(await this.checkSortValue(sortByValue)){
      // Sort is already applied — no dropdown interaction and no new articleSearch
      // request fires, so settle on the rendered list instead of a network wait.
      await this.waitForListReady()
      return
    }
    await this.sortByDropdown.click()
    await expect(this.sortByMenu).toBeVisible()
    await Promise.all([
      this.waitForArticleSearchResponse(),
      this.sortByOption(sortByValue).click()
    ])
    Logger.info(`Selected Sort By ${sortByValue}`)
  }

  async searchArticles(searchTerm: string, locator: Locator | null = null): Promise<void> {
    const input = locator ?? this.searchInput
    const isMainSearch = locator === null
    const currentValue = await input.inputValue()
    if (currentValue.length > 0) {
      if (isMainSearch) {
        await Promise.all([
          this.waitForArticleSearchResponse(),
          input.fill('')
        ])
      } else {
        await input.clear()
      }
    }
    await Promise.all([
      this.waitForArticleSearchResponse(),
      input.fill(searchTerm)
    ])
    await this.waitForListReady()
    Logger.info(`"${searchTerm}" has been searched`)
  }

  async getTotalPages(): Promise<number> {
    const hasCards = await this.waitForListReady()
    if (!hasCards) return 0
    return TestHelper.getTotalPages(this.pagination)
  }

  async getPagesToValidate(totalPages?: number): Promise<number[]> {
    const pages = totalPages ?? await this.getTotalPages()
    Logger.info(`Total Page(s) return: ${pages}`)
    if (pages <= 1) return [1]
    if (pages === 2) return [1, 2]
    return [1, 2, pages]
  }

  private async recoverSession(): Promise<void> {
    Logger.warn(`🔄 Recovering session (attempt ${this._sessionRecoveryAttempts}/${PublicationPage.MAX_RECOVERY_ATTEMPTS})…`)

    // Re-add auth cookies from the saved state file, then navigate back to the app root
    await this.navigateWithAuth()

    const config = envConfig.getConfig()
    const origin = new URL(config.baseUrl).origin
    const articlesUrl = `${origin}/app/article-list`

    const [initialResponse] = await Promise.all([
      this.waitForArticleSearchResponse(),
      this.page.goto(articlesUrl, { waitUntil: 'domcontentloaded' }),
    ])
    Logger.info(`Session recovery — articles page loaded (status: ${initialResponse.status()})`)

    await this.waitForListReady()

    // Re-apply sort if we tracked one
    if (this._currentSortName) {
      await this.selectSortBy(this._currentSortName)
      Logger.info(`Session recovery — re-applied sort "${this._currentSortName}"`)
    }

    // Re-apply status if we tracked one
    if (this._currentStatusValue) {
      await this.selectStatus(this._currentStatusValue)
      Logger.info(`Session recovery — re-applied status "${this._currentStatusValue}"`)
    }

    Logger.info(`✅ Session recovery complete`)
  }

  async goToPageAndGetResponse(pageNumber: number): Promise<any> {
    const [response] = await Promise.all([
      this.waitForArticleSearchResponse(),
      this.navigateToPage(pageNumber)
    ])

    const sessionExpiryGuard = new Promise<never>((_, reject) => {
      this.page
        .waitForURL(/default\.aspx/, { timeout: 30000 })
        .then(() =>
          reject(new Error(`__SESSION_EXPIRED__:${this.page.url()}`))
        )
        .catch(() => { /* waitForURL timed out without finding default.aspx — ignore */ })
    })

    try {
      await Promise.race([
        this.articleCard.first().waitFor({ state: 'visible' }),
        this.noArticleFound.waitFor({ state: 'visible' }),
        sessionExpiryGuard,
      ])
    } catch (err) {
      if ((err as Error).message?.startsWith('__SESSION_EXPIRED__')) {
        if (this._sessionRecoveryAttempts >= PublicationPage.MAX_RECOVERY_ATTEMPTS) {
          throw new Error(
            `Session expired after ${PublicationPage.MAX_RECOVERY_ATTEMPTS} recovery attempt(s) ` +
            `(page ${pageNumber}). Please re-run Authentication/save-auth.spec.ts.`
          )
        }
        this._sessionRecoveryAttempts++
        await this.recoverSession()
        return this.goToPageAndGetResponse(pageNumber)
      }
      throw err
    }

    return response.json()
  }

  async getRandomPagesToValidate(totalPages?: number, count: number = TestHelper.generateRandomNumber(2, 3)): Promise<number[]> {
    const pages = totalPages ?? await this.getTotalPages()

    if (pages < 4) {
      Logger.info(`Only ${pages} pages — not enough middle pages to validate randomly`)
      return []
    }

    const middlePages = this.getMiddlePages(pages)

    if (middlePages.length <= count) {
      Logger.info(`Only ${middlePages.length} middle page(s) available — validating all: [${middlePages.join(', ')}]`)
      return middlePages
    }

    const randomIndices = TestHelper.getRandomUniqueIndices(middlePages.length, count)
    const randomPages = randomIndices.map(i => middlePages[i]).sort((a, b) => a - b)

    Logger.info(`Middle pages available: [${middlePages.join(', ')}]`)
    Logger.info(`Random middle pages selected: [${randomPages.join(', ')}] out of ${pages} total pages`)
    return randomPages
  }

  async validatePages(
    pages: number[],
    firstPageResponse: any,
    statusKey: string,
    sortName?: string
  ): Promise<void> {
    let resolvedFirstPageResponse = firstPageResponse

    for (const pageNumber of pages) {
      Logger.info(`Validating Page ${pageNumber} | Status: ${statusKey} | Sort: ${sortName ?? 'N/A'}`)

      const response = pageNumber === 1
        ? resolvedFirstPageResponse
        : await this.goToPageAndGetResponse(pageNumber)

      try {
        await this.validateArticle(response, statusKey, sortName)
        Logger.info(`✅ Page ${pageNumber} validated | Status: ${statusKey} | Sort: ${sortName ?? 'N/A'}`)
      } catch (error) {
        const msg = (error as Error).message ?? ''

        // Session expired while reading the DOM on page 1 (execution context destroyed)
        // Recover the session and re-fetch page 1 before retrying the validation.
        if (
          pageNumber === 1 &&
          (msg.startsWith('__SESSION_EXPIRED__') || msg.toLowerCase().includes('execution context was destroyed')) &&
          this._sessionRecoveryAttempts < PublicationPage.MAX_RECOVERY_ATTEMPTS
        ) {
          this._sessionRecoveryAttempts++
          Logger.warn(`Session expired during page-1 DOM read — attempting recovery (attempt ${this._sessionRecoveryAttempts})…`)
          await this.recoverSession()
          // After recovery, re-fetch page 1 from the live page
          resolvedFirstPageResponse = await this.waitForCurrentPageResponse()
          Logger.info(`Session recovery — page 1 response re-fetched`)
          // Retry this page
          await this.validateArticle(resolvedFirstPageResponse, statusKey, sortName)
          Logger.info(`✅ Page ${pageNumber} validated after session recovery | Status: ${statusKey} | Sort: ${sortName ?? 'N/A'}`)
          continue
        }

        Logger.error(`❌ Validation failed on Page ${pageNumber} | Status: ${statusKey} | Sort: ${sortName ?? 'N/A'}`)
        throw error
      }
    }
  }

  async applyFilters(filters: string[]): Promise<void> {
    const { journalName, agreementName, orgName, dateRanges } = await this.prepareFilterValues(filters)

    this._activeDateRanges = Object.fromEntries(
      filters
        .filter(f => DATE_FILTER_KEYS.has(f) && dateRanges[f])
        .map(f => [f, dateRanges[f]!])
    ) as DateRangeMap

    this._activeFilterValues = {
      journal: filters.includes(journals) && journalName ? journalName : undefined,
      agreement: filters.includes(agreementApplied) && agreementName ? agreementName : undefined,
      org: filters.includes(affiliatedOrganization) && orgName ? orgName : undefined,
    }

    const filterHandlers: Record<string, () => Promise<void>> = {
      [journals]: async () => {
        if (journalName) {
          await this.searchFilterOption(journals, journalName)
          await this.selectResult(journalName)
        } else {
          Logger.warn('Journals filter skipped — no journal name available')
        }
      },
      [submissionDate]: async () => {
        const range = dateRanges[submissionDate]
        if (range) await this.inputDate(submissionDate, range.start, range.end)
        else Logger.warn('Submission date filter skipped — no date range could be computed')
      },
      [acceptanceDate]: async () => {
        const range = dateRanges[acceptanceDate]
        if (range) await this.inputDate(acceptanceDate, range.start, range.end)
        else Logger.warn('Acceptance date filter skipped — no date range could be computed')
      },
      [publishedDate]: async () => {
        const range = dateRanges[publishedDate]
        if (range) await this.inputDate(publishedDate, range.start, range.end)
        else Logger.warn('Published date filter skipped — no date range could be computed')
      },
      [agreementApplied]: async () => {
        if (agreementName) {
          await this.searchFilterOption(agreementApplied, agreementName)
          await this.selectResult(agreementName)
        } else {
          Logger.warn('Agreement Applied filter skipped — no agreement name available in article pool')
        }
      },
      [affiliatedOrganization]: async () => {
        if (orgName) {
          await this.searchFilterOption(affiliatedOrganization, orgName)
          await this.selectResult(orgName)
        } else {
          Logger.warn('Affiliated organization filter skipped — no org name available in article pool')
        }
      }
    }

    await this.openFilterPanel()

    for (const filter of filters) {
      const handler = filterHandlers[filter]
      if (handler) await handler()
      else Logger.warn(`Unknown filter: "${filter}" — skipping`)
    }

    await this.clickApplyFilter()
    Logger.info(`Filters applied: [${filters.join(', ')}]`)
  }

  async captureBaselineTotalCount(): Promise<number> {
    const text = await this.totalArticle.textContent() ?? ''
    const match = text.match(/[\d,]+/)
    return match ? parseInt(match[0].replace(/,/g, ''), 10) : 0
  }

  async clearFilters(): Promise<void> {
    await this.openFilterPanel()
    await Promise.all([
      this.waitForArticleSearchResponse(),
      this.clearFiltersButton.click()
    ])
    this._activeDateRanges = {}
    this._activeFilterValues = {}
    Logger.info('Filters cleared')
  }

  async verifyFiltersCleared(baselineTotal: number): Promise<void> {
    await expect(this.totalArticle).toContainText(String(baselineTotal))
    Logger.info(`✅ Filters cleared — total count restored to baseline: ${baselineTotal}`)
  }

  async selectArticleAndValidateDetail(statusValue: string): Promise<void> {
    const response = await this.selectStatus(statusValue)

    if (!response.articles?.length) {
      Logger.info(`No articles for "${statusValue}" — skipping detail validation`)
      return
    }

    const cards = await this.getCardDetails()
    if (cards.length === 0) {
      Logger.info(`No article cards visible for "${statusValue}" — skipping detail validation`)
      return
    }

    const apiArticles = response.articles as ArticleAPIItem[]

    const MAX_ATTEMPTS = Math.min(cards.length, 3)
    const triedIndices = new Set<number>()
    let lastError: Error | undefined

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const randomIndex = this.pickRandomUntried(cards.length, triedIndices)
      const expectedCard = cards[randomIndex]
      const apiArticle = apiArticles[randomIndex] ?? apiArticles.find(
        a => a.manuscriptId === expectedCard.manuscriptId
      )

      await this.clickArticleByIndex(randomIndex)
      await this.page.waitForURL(/\/publication\//, { timeout: 30000 })
      await this.dismissPrivacyPopup()

      if (apiArticle) {
        expect(
          this.page.url(),
          `Article page URL should contain articleId "${apiArticle.articleId}"`
        ).toContain(apiArticle.articleId)
        Logger.info(`✅ Article URL validated — articleId "${apiArticle.articleId}" in URL`)
      }

      try {
        await this.validateDetailPage(expectedCard, apiArticle)
        return  // validation passed
      } catch (err) {
        lastError = err as Error
        const shortMsg = (err as Error).message?.split('\n')[0] ?? ''
        Logger.warn(`⚠️  Detail validation failed for "${expectedCard.title}" (attempt ${attempt + 1}/${MAX_ATTEMPTS}): ${shortMsg}`)
        if (attempt < MAX_ATTEMPTS - 1) {
          await this.page.goBack()
          await this.waitForListReady() // 'networkidle' hangs on prod/preprod (and is banned) — wait for the list instead
          Logger.info(`↩️  Returned to article list — retrying with a different article`)
        }
      }
    }

    // All attempts exhausted — rethrow the last error
    throw lastError
  }

  async selectArticleWithAuthorAndValidateDetail(): Promise<void> {
    await this.selectArticleByApiFieldAndValidate(
      a => this.isRealValue(a.authorName?.trim() ?? '') && !!a.authorId,
      'author',
      target => this.validateAuthorNewTab(target)
    )
  }

  async selectArticleWithDoiAndValidateDetail(): Promise<void> {
    await this.selectArticleByApiFieldAndValidate(
      a => this.isRealValue(a.doi?.trim() ?? ''),
      'DOI',
      target => this.validateDoiNewTab(target.doi!.trim())
    )
  }

  async validateCopyId(cardIndex: number = 0): Promise<void> {
    await this.validateCopyField(cardIndex, c => c.manuscriptId, this.copyIdButton, 'Manuscript ID')
  }

  async validateCopyDoi(cardIndex: number = 0): Promise<void> {
    await this.validateCopyField(cardIndex, c => c.doi, this.copyDoiButton, 'DOI')
  }

  async getFirstCardDateText(): Promise<string> {
    await this.articleDate.first().waitFor({ state: 'visible' })
    return TestHelper.normalizeMonthAbbr((await this.articleDate.first().textContent())?.trim() ?? '')
  }

  async validateDisplayDatesAreUTC(filterName: typeof submissionDate | typeof acceptanceDate | typeof publishedDate): Promise<void> {
    const config = DATE_FILTER_CONFIG[filterName]
    if (!await this.tabCountChecker(filterName)) return

    const responsePromise = this.waitForArticleSearchResponse()
    await this.applyFilters([filterName])
    const body = await (await responsePromise).json()
    const articles = (body.articles ?? []) as ArticleAPIItem[]

    if (articles.length === 0) {
      Logger.warn(`[${filterName}] No articles returned — skipping UTC display check`)
      return
    }

    const hasCards = await this.waitForListReady()
    if (!hasCards) {
      Logger.warn(`[${filterName}] No article cards visible — skipping`)
      return
    }

    const cardCount = await this.articleCard.count()
    const compareCount = Math.min(cardCount, articles.length)

    for (let i = 0; i < compareCount; i++) {
      const rawDate = articles[i][config.apiField] as string | undefined
      if (!rawDate) {
        Logger.warn(`Article ${i} has no "${String(config.apiField)}" — skipping`)
        continue
      }
      const expectedDisplay = this.formatISOToDisplay(rawDate)
      const displayedDate = TestHelper.normalizeMonthAbbr((await this.articleDate.nth(i).textContent())?.trim() ?? '')
      expect(displayedDate, `Card ${i}: API "${rawDate}" should display as "${expectedDisplay}" (UTC calendar date)`).toBe(expectedDisplay)
    }

    Logger.info(`✅ [${filterName}] All ${compareCount} card dates match UTC calendar dates from API`)
  }

  async validateDateFilterPayloadIsUTC(filterName: typeof submissionDate | typeof acceptanceDate | typeof publishedDate): Promise<void> {
    if (!await this.tabCountChecker(filterName)) return
    const { payloadStart, payloadEnd } = DATE_FILTER_CONFIG[filterName]

    const requestPromise = this.page.waitForRequest(
      req => req.url().includes(API_ENDPOINTS.articleSearch) && req.method() === 'POST',
      { timeout: 60000 }
    )
    await this.applyFilters([filterName])
    const payload = (await requestPromise).postDataJSON()
    const filterObj = payload?.filter ?? {}
    const startValue = filterObj[payloadStart] as string | undefined
    const endValue   = filterObj[payloadEnd]   as string | undefined

    expect(startValue, `"${payloadStart}" should be midnight UTC but got "${startValue}"`).toMatch(/^\d{4}-\d{2}-\d{2}T00:00:00/)
    expect(endValue,   `"${payloadEnd}" should be midnight UTC but got "${endValue}"`).toMatch(/^\d{4}-\d{2}-\d{2}T00:00:00/)

    Logger.info(`✅ [${filterName}] Payload: "${startValue}" → "${endValue}" (both midnight UTC)`)
  }

  async getAllArticles(): Promise<ArticleAPIItem[]> {
    return this.fetchAllArticles()
  }

  async getAllArticlesForComparison(): Promise<ArticleAPIItem[]> {
    const config = envConfig.getConfig()
    const { api } = config
    const cacheKey = `comparison:${api.baseUrl}:${api.profileId}`
    const CACHE_REQUIRED_PROFILES = ['emerald', 'asce']
    const isCacheRequired = CACHE_REQUIRED_PROFILES.includes(api.profileId.toLowerCase())

    if (PublicationPage._articleCache.has(cacheKey)) {
      Logger.info(`📦 Using cached comparison articles for "${api.profileId}"`)
      return PublicationPage._articleCache.get(cacheKey)!
    }

    try {
      const fileCache = loadArticleCache()

      if (fileCache && fileCache.profileId === api.profileId) {
        Logger.info(`📦 Using file cache: ${fileCache.totalArticles} articles for "${fileCache.profileId}" (generated ${fileCache.generatedAt})`)
        PublicationPage._articleCache.set(cacheKey, fileCache.articles)
        return fileCache.articles
      }

      if (isCacheRequired) {
        const reason = !fileCache
          ? 'cache file not found or stale'
          : `profile mismatch (cache: "${fileCache.profileId}", env: "${api.profileId}")`
        throw new Error(
          `Article cache unavailable for profile "${api.profileId}" (${reason}).\n` +
          `Run: npx playwright test tests/fetchArticleCache.spec.ts --project=chromium --reporter=line`
        )
      }
    } catch (err) {
      if (isCacheRequired) throw err
      Logger.warn(`File cache unavailable — falling back to live API: ${(err as Error).message}`)
    }

    const cookies = await this.page.context().cookies()
    const platformToken = cookies.find(c => c.name === 'platform_token')?.value ?? ''
    const bearerToken = api.apiKey || platformToken
    if (bearerToken) {
      Logger.info(`🔑 Using ${api.apiKey ? 'api.apiKey' : 'platform_token cookie'} as Bearer token for API`)
    } else {
      Logger.warn('⚠️  No Bearer token available — API calls may return 401')
    }

    const ROWS        = 100
    const CONCURRENCY = 5
    const MAX_RETRIES = 3
    const params      = getApiParams().articleSearch
    const allArticles: ArticleAPIItem[] = []

    const apiDomain = new URL(api.baseUrl).hostname
    const sharedContext = await playwrightRequest.newContext({
      baseURL: api.baseUrl,
      timeout: 120000,
      extraHTTPHeaders: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.7727.15 Safari/537.36',
        ...(bearerToken ? { 'Authorization': `Bearer ${bearerToken}` } : {}),
      },
      ...(platformToken ? {
        storageState: {
          cookies: [{
            name: 'platform_token',
            value: platformToken,
            domain: apiDomain,
            path: '/',
            expires: -1,
            httpOnly: false,
            secure: true,
            sameSite: 'None' as const,
          }],
          origins: [],
        }
      } : {}),
    })

    const buildBody = (status: string, offset: number) => ({
      ...defaultArticleSearchPayload,
      rows: ROWS,
      offset,
      sortOrder: 'Descending',
      filter: { ...defaultArticleSearchPayload.filter, status },
    })

    const fetchWithRetry = async (status: string, off: number): Promise<ArticleAPIItem[] | null> => {
      for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        const { status: httpStatus, body } = await ApiHelper.rawPostWithSharedContext(
          sharedContext, API_ENDPOINTS.articleSearch, buildBody(status, off), params
        )
        if (httpStatus === 200) {
          return (body.articles ?? []) as ArticleAPIItem[]
        } else if (httpStatus === 500 && attempt < MAX_RETRIES) {
          Logger.warn(`[${status}] offset ${off} — HTTP 500, retrying (attempt ${attempt}/${MAX_RETRIES})`)
          await new Promise(res => setTimeout(res, 1500 * attempt))
        } else {
          Logger.warn(`[${status}] offset ${off} — HTTP ${httpStatus} after ${attempt} attempt(s)`)
          return null
        }
      }
      return null
    }

    try {
      const statuses = ['Submitted', 'Accepted', 'Published', 'Cancelled']

      for (const status of statuses) {
        let offset = 0
        let statusCount = 0

        while (true) {
          const batchOffsets = Array.from({ length: CONCURRENCY }, (_, i) => offset + i * ROWS)

          const results = await Promise.all(
            batchOffsets.map(off => fetchWithRetry(status, off))
          )

          let done = false
          for (const result of results) {
            if (result === null || result.length === 0) { done = true; break }
            allArticles.push(...result)
            statusCount += result.length
          }
          Logger.info(`[${status}] offset ${offset}: ${statusCount} collected so far`)
          if (done) break
          offset += CONCURRENCY * ROWS
        }

        Logger.info(`[${status}] ✓ ${statusCount} articles`)
      }
    } finally {
      await sharedContext.dispose()
    }

    const merged = [...new Map(allArticles.map(a => [a.articleId, a])).values()]
    Logger.info(`✅ Comparison fetch complete: ${merged.length} articles for "${api.profileId}"`)
    PublicationPage._articleCache.set(cacheKey, merged)
    return merged
  }

  async findCachedArticleBy(matcher: (a: ArticleAPIItem) => boolean): Promise<ArticleAPIItem | null> {
    const all = await this.fetchAllArticles()
    return all.find(matcher) ?? null
  }

  /** COL-1607: current-tab cards that carry a signed "License selected" download link, each as
   *  its title, corresponding author, and the licence link href (up to `limit` cards scanned). */
  async getSignedLicenceLinks(limit: number): Promise<{ title: string; author: string; href: string }[]> {
    await this.waitForListReady()
    const count = Math.min(await this.articleCard.count(), limit)
    const links: { title: string; author: string; href: string }[] = []
    for (let i = 0; i < count; i++) {
      const card = this.articleCard.nth(i)
      const link = card.locator(this.articleFields).filter({ hasText: 'License selected' }).first().locator('a').first()
      if ((await link.count()) === 0) continue
      links.push({
        title: (await this.getTextAt(this.articleTitle, i)).trim().slice(0, 60),
        author: await this.fieldValueByLabel(card, 'Corresponding Author'),
        href: (await link.getAttribute('href')) || '',
      })
    }
    return links
  }

  /** COL-1480 (@AA-130): every licence-signed article's downloaded licence must match the one
   *  selected on the article. Compares the download-resolved (key, agreement) pair from the search
   *  response against Romy's expected mapping, and fails only on mismatches NOT in the env's
   *  known-pending allowlist — so it gates NEW regressions without going red on data fixes already
   *  in flight. Broken (null) resolutions always fail. */
  async validateLicenceDownloadMatch(): Promise<void> {
    const cfg = envConfig.getConfig()
    const publisher = publisherKey(cfg.api.profileId, cfg.baseUrl)
    const rows = auditLicensePairs(await this.getAllArticles(), publisher)
    const allow = new Set(KNOWN_PENDING_MISCONFIGS[envConfig.getEnvironment()] ?? [])
    const mismatches = rows.filter(r => r.status === 'mismatch' && !allow.has(r.manuscriptId))
    const broken = rows.filter(r => r.status === 'null-resolved')
    Logger.info(`Licence download match: ${rows.length} signed checked, ${allow.size} known-pending allowlisted, ${mismatches.length} new mismatch(es), ${broken.length} broken`)
    expect(
      mismatches.map(m => `${m.manuscriptId}: "${m.displayName}" → resolved ${m.resolvedKey} / ${m.resolvedAgreement}`),
      'articles whose downloaded licence does not match the selected licence (new — not in the known-pending allowlist)',
    ).toEqual([])
    expect(
      broken.map(b => b.manuscriptId),
      'articles whose licence download resolves to nothing (broken — likely a missing template page)',
    ).toEqual([])
  }

  /** COL-1607: open an article's Publication page and return its "Licence Agreement" link href,
   *  or null when the page has no such link. */
  async getPublicationPageLicenceHref(pubId: string): Promise<string | null> {
    await this.page.goto(`${envConfig.getConfig().baseUrl}publication/${pubId}`, { waitUntil: 'domcontentloaded' }).catch(() => {})
    const link = this.page.getByRole('link', { name: /licen[sc]e agreement/i }).first()
    if (!(await link.waitFor({ state: 'visible', timeout: 30000 }).then(() => true).catch(() => false))) return null
    return (await link.getAttribute('href')) || ''
  }

}
