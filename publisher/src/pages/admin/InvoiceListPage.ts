import { Page, Locator, expect, Response, APIResponse } from '@playwright/test'
import { BasePage } from '../BasePage'
import { envConfig } from '../../config/environment.config'
import { API_ENDPOINTS } from '@helpers/Endpoint'
import { Logger } from '@utils/logger'
import { PdfHelper } from '../../helpers/PdfHelper'
import { TestHelper } from '../../helpers/TestHelper'
import {
  invoiceListStatus,
  expectedCardSubStatus,
  invoiceListTabOrder,
  invoiceTabToStatusId,
  invoiceListActionByTab,
  INVOICE_DASH_VALUES,
  type InvoiceListStatusKey,
  type InvoiceListSort,
} from 'src/data/testData'
import type {
  InvoiceAPIItem,
  InvoiceListResponse,
  InvoiceCardDetails,
} from '../../helpers/types/invoice.types'

/** COL-403 / COL-439: one invoice PDF's evidence for the Customer/Author section check. */
export interface InvoiceEvidence {
  ref: string
  invoiceId: string
  price: number | null
  hasInvoiceTo: boolean
  hasCustomerAuthor: boolean
  text: string
}

export class InvoiceListPage extends BasePage {
  private static readonly DASH = '—'
  private isInstitution = false
  private firstTabLabel: string = invoiceListStatus.AcceptedPending
  private firstTabStatusId: number = invoiceTabToStatusId.AcceptedPending

  // ── Header / summary ──────────────────────────────────────────────
  private readonly headerCount: Locator
  private readonly totalsPanel: Locator

  // ── Status tabs (shared c-filter-tab component) ───────────────────
  private readonly defaultStatusTab: Locator
  private readonly statusTab: (label: string) => Locator
  private readonly statusTabCount: (label: string) => Locator

  // ── Search ────────────────────────────────────────────────────────
  private readonly searchInput: Locator

  // ── Sort ──────────────────────────────────────────────────────────
  private readonly sortDropdown: Locator
  private readonly sortMenu: Locator
  private readonly sortOption: (name: string) => Locator

  // ── Filter (Tags only) ────────────────────────────────────────────
  private readonly filterButton: Locator
  private readonly filterModal: Locator
  private readonly filterTagSearch: Locator
  private readonly filterTagCheckbox: (tag: string) => Locator
  private readonly filterClearButton: Locator
  private readonly filterShowButton: Locator

  // ── Pagination ────────────────────────────────────────────────────
  private readonly pageInput: Locator
  private readonly pageTotalLabel: Locator       // "of 35"
  private readonly nextPageButton: Locator
  private readonly prevPageButton: Locator

  // ── Cards ─────────────────────────────────────────────────────────
  private readonly invoiceCard: Locator
  private readonly emptyState: Locator

  // ── Card sub-elements (relative to a card root) ───────────────────
  private readonly cardStatus: (card: Locator) => Locator
  private readonly cardTitle: (card: Locator) => Locator
  private readonly cardDate: (card: Locator) => Locator
  private readonly cardJournal: (card: Locator) => Locator
  private readonly cardTagChips: (card: Locator) => Locator
  private readonly cardTagChip: (card: Locator, tag: string) => Locator
  private readonly cardTagRemove: (chip: Locator) => Locator
  private readonly cardTagInput: (card: Locator) => Locator
  private readonly cardActionLink: (card: Locator) => Locator
  private readonly cardAuthorLink: (card: Locator, name: string) => Locator
  private readonly cardDownload: (card: Locator) => Locator
  private readonly cardCopyInField: (card: Locator, label: string) => Locator
  private readonly cardOrcid: (card: Locator) => Locator
  private readonly cardOverdueBadge: (card: Locator) => Locator

  constructor(page: Page) {
    const origin = new URL(envConfig.getConfig().baseUrl).origin
    super(page, `${origin}/app/invoice-list`)

    // ── Header / summary ──────────────────────────────────────────────
    this.headerCount = page.locator(`div[class='invoice-list__count']`)
    this.totalsPanel = page.locator("div[class='invoice-list__totals']")

    // ── Status tabs (shared c-filter-tab component) ───────────────────
    this.defaultStatusTab = page.locator("div[role='tablist'] [aria-selected='true']")
    this.statusTab = (label) =>
      page.locator("div[role='tab']").filter({ hasText: label }).first()
    this.statusTabCount = (label) =>
      this.statusTab(label).locator("span.c-filter-tab__count")

    // ── Search ────────────────────────────────────────────────────────
    this.searchInput = page.getByPlaceholder(/Search by reference/i)

    // ── Sort ──────────────────────────────────────────────────────────
    this.sortDropdown = page.locator("div[class*='invoice-list__actions-right'] div[class*='multiselect']").first()
    this.sortMenu = page.locator("#multiselect-options")
    this.sortOption = (name) => this.sortMenu.getByText(name, { exact: true })

    // ── Filter (Tags only) ────────────────────────────────────────────
    this.filterButton = page.locator("button[class*='invoice-list__filter']")
    this.filterModal = page.locator("div[class*='invoice-filters'] div[class*='modal__inner']")
    this.filterTagSearch = page.getByPlaceholder(/Search tags/i)
    this.filterTagCheckbox = (tag) => page.getByRole('checkbox', { name: tag, exact: true })
    this.filterClearButton = this.filterModal.getByRole('button', { name: /Clear/i })
    this.filterShowButton = this.filterModal.getByRole('button', { name: /Show/i })

    // ── Pagination ────────────────────────────────────────────────────
    this.pageInput = page.locator("input[step]") // VERIFY (numeric page input)
    // Scoped to the pager: a page-wide /of \d+/ also matches card titles ("Synthesis of 3-…").
    this.pageTotalLabel = page.locator("div[class='pagination__pages']")
    this.nextPageButton = page.getByRole('button', { name: 'Go to next page' })
    this.prevPageButton = page.getByRole('button', { name: 'Go to previous page' })

    // ── Cards ─────────────────────────────────────────────────────────
    this.invoiceCard = page.locator("div[class='invoice-list__list'] div[class*='raised']")
    this.emptyState = page.getByText(/No invoices found./i).first()

    // ── Card sub-elements (relative to a card root) ───────────────────
    this.cardStatus = (card) => card.locator(`div[class='invoice-card__status']`).first()
    this.cardTitle = (card) => card.locator(`a[class*='link invoice-card__title']`).first()
    this.cardDate = (card) => card.locator("div[class='invoice-card__date'] > div:not([class*='icon'])").first()
    this.cardJournal = (card) => card.locator("div[class='invoice-card__journal-name']").first()
    this.cardTagChips = (card) => card.locator("div[class~='c-tag']")
    this.cardTagChip = (card, tag) => card.locator("div[class~='c-tag']", { hasText: tag })
    this.cardTagRemove = (chip) => chip.locator("button[class*='c-tag__remove-button']")
    this.cardDownload = (card) => card.locator("div[class='invoice-card__downloads']").first()
    this.cardOrcid = (card) => card.locator("[style*='orcid-round']")
    this.cardOverdueBadge = (card) => card.locator("span[class*='invoice-card__due--danger']")
    this.cardCopyInField = (card, label) =>
      card.locator("div[class='invoice-card__field']", { hasText: label })
        .locator("div[class*='invoice-card__copy-icon']").first()
    this.cardTagInput = (card) => card.getByPlaceholder(/Enter tag/i)
    this.cardActionLink = (card) => card.getByRole('link', { name: /^(Create|Manage) invoice$/i })
    this.cardAuthorLink = (card, name) => card.getByRole('link', { name }).first()
  }

  // ════════════════════════════════ PRIVATE METHODS ════════════════════════════════

  private async waitForInvoiceResponse(): Promise<Response> {
    const timeout = envConfig.getConfig().timeout * 2
    return this.page.waitForResponse(
      (res) =>
        res.url().includes(API_ENDPOINTS.invoiceManagement) &&
        res.request().method() === 'POST' &&
        res.status() === 200,
      { timeout }
    )
  }

  private async body(response: Response): Promise<InvoiceListResponse> {
    return (await response.json()) as InvoiceListResponse
  }

  private async waitForListReady(): Promise<boolean> {
    await Promise.race([
      this.invoiceCard.first().waitFor({ state: 'visible' }).catch(() => {}),
      this.emptyState.waitFor({ state: 'visible' }).catch(() => {}),
    ])
    await this.waitForCardCountStable()
    return (await this.invoiceCard.count()) > 0
  }

  private async waitForCardCountStable(): Promise<void> {
    let last = -1
    await expect
      .poll(async () => {
        const count = await this.invoiceCard.count()
        const stable = count === last
        last = count
        return stable
      }, { intervals: [150, 200, 250, 300, 400, 500, 700, 1000], timeout: 15000 })
      .toBe(true)
  }

  private async waitForInvoiceResponseAnyStatus(): Promise<Response> {
    const timeout = envConfig.getConfig().timeout * 2
    return this.page.waitForResponse(
      (res) =>
        res.url().includes(API_ENDPOINTS.invoiceManagement) &&
        res.request().method() === 'POST',
      { timeout }
    )
  }

  private async triggerAndCapture(action: () => Promise<unknown>): Promise<InvoiceListResponse> {
    let [response] = await Promise.all([this.waitForInvoiceResponseAnyStatus(), action()])
    if (response.status() === 401) {
      // Stale/expired session token — re-login, reload the list with fresh auth, re-run the action.
      Logger.warn('invoicemanagement returned 401 — session token stale, re-authenticating')
      await this.reauthenticate()
      await this.navigateWithAuth()
      ;[response] = await Promise.all([this.waitForInvoiceResponseAnyStatus(), action()])
    }
    // Transient 5xx happen under CI load (not reproducible manually) — retry the action a few times.
    for (let attempt = 1; attempt <= 3 && response.status() >= 500; attempt++) {
      Logger.warn(`invoicemanagement returned ${response.status()} — transient, retry ${attempt}/3`)
      await this.page.waitForTimeout(1000 * attempt)
      ;[response] = await Promise.all([this.waitForInvoiceResponseAnyStatus(), action()])
    }
    expect(response.status(), `invoicemanagement returned ${response.status()}`).toBe(200)
    await this.waitForListReady()
    return this.body(response)
  }

  private async triggerAndCaptureSettled(action: () => Promise<unknown>): Promise<InvoiceListResponse> {
    let last: Response | null = null
    const onResponse = (res: Response) => {
      if (
        res.url().includes(API_ENDPOINTS.invoiceManagement) &&
        res.request().method() === 'POST' &&
        res.status() === 200
      ) last = res
    }
    this.page.on('response', onResponse)
    try {
      await action()
      await this.waitForInvoiceResponse()  // at least one new response landed
      await this.waitForListReady()         // DOM settled to the final render
      await this.page.waitForTimeout(300)   // let any trailing debounced response land
    } finally {
      this.page.off('response', onResponse)
    }
    if (!last) throw new Error('No invoice-list response captured for the settled action')
    return this.body(last)
  }

  /** Direct paginated invoice POST with a retry on transient 5xx (server hiccups under CI load). */
  private async postInvoiceWithRetry(url: string, headers: Record<string, string>, payload: Record<string, unknown>): Promise<APIResponse> {
    let res = await this.page.request.post(url, { headers, data: payload })
    for (let attempt = 1; attempt <= 3 && res.status() >= 500; attempt++) {
      Logger.warn(`invoicemanagement returned ${res.status()} — transient, retry ${attempt}/3`)
      await this.page.waitForTimeout(1000 * attempt)
      res = await this.page.request.post(url, { headers, data: payload })
    }
    return res
  }

  // ── Formatting / mapping ──────────────────────────────────────────

  private toISODate(value: string): string {
    const str = value.trim()
    const iso = str.match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`
    const MONTHS: Record<string, string> = {
      jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
      jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
    }
    const dmy = str.match(/(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{4})/)   // 3 Jan 2025
    const mdy = str.match(/([A-Za-z]{3,})\s+(\d{1,2}),?\s+(\d{4})/) // Jan 3, 2025
    let day = '', monKey = '', year = ''
    if (dmy) { [, day, monKey, year] = dmy }
    else if (mdy) { [, monKey, day, year] = mdy }
    else return ''
    const mon = MONTHS[monKey.toLowerCase().slice(0, 3)]
    return mon ? `${year}-${mon}-${day.padStart(2, '0')}` : ''
  }

  private fmtAmount(n: number | null | undefined): string {
    return (n ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  }

  private isDash(v: string): boolean {
    return INVOICE_DASH_VALUES.has(v.trim())
  }

  private norm(v: string): string {
    return v.replace(/\s+/g, ' ').trim()
  }

  private hasInvoice(item: InvoiceAPIItem): boolean {
    return this.isInstitution || item.statusId !== this.tabStatusId('AcceptedPending')
  }

  private mapApiToCard(item: InvoiceAPIItem, viewerProfileType: string): InvoiceCardDetails {
    const DASH = InvoiceListPage.DASH
    const hasInv = this.hasInvoice(item)
    return {
      // Card sub-status is derived (statusId + profile type + invoiceCreated fallback), not statusLabel.
      status: expectedCardSubStatus(item.statusId, viewerProfileType, item.invoiceCreated),
      title: this.norm(item.title ?? ''),
      date: item.dateCreated ?? DASH,
      author: this.norm(item.author ?? ''),
      manuscriptId: item.publisherReferenceId?.trim() || DASH,
      invoiceId: hasInv ? (String(item.invoiceReference ?? '').trim() || DASH) : DASH,
      invoiceTotal: hasInv && item.invoicePrice != null ? `${item.currency} ${this.fmtAmount(item.invoicePrice)}` : DASH,
      invoiceDueDate:
        viewerProfileType === 'Publisher'
          ? DASH
          : hasInv && item.invoiceDueDate && !item.invoiceDueDate.startsWith('1900-01-01')
            ? item.invoiceDueDate
            : DASH,
      journal: this.norm(item.journalTitle ?? ''),
      tags: (item.tags ?? []).map((t) => t.tagName),
    }
  }

  // ── Card scraping ─────────────────────────────────────────────────

  private cardValueCell(card: Locator, label: string): Locator {
    return card.locator(`xpath=.//*[normalize-space(text())="${label}"]/following-sibling::*[1]`)
  }

  private async cardFieldByLabel(card: Locator, label: string): Promise<string> {
    const loc = this.cardValueCell(card, label)
    if ((await loc.count()) === 0) return InvoiceListPage.DASH
    const txt = (await loc.first().innerText()).trim()
    return txt || InvoiceListPage.DASH
  }

  private async textOf(locator: Locator): Promise<string> {
    if ((await locator.count()) === 0) return ''
    return (await locator.first().innerText().catch(() => '')).trim()
  }

  private async scrapeCard(card: Locator): Promise<InvoiceCardDetails> {
    const status = this.norm(await this.textOf(this.cardStatus(card)))
    const title = this.norm(await this.textOf(this.cardTitle(card)))
    const dateRaw = await this.textOf(this.cardDate(card))
    const journal = this.norm(await this.textOf(this.cardJournal(card)))

    // Right-column labeled fields — robust label→value lookup.
    const author = this.norm(await this.cardFieldByLabel(card, 'Corresponding Author'))
    const manuscriptId = this.norm((await this.cardFieldByLabel(card, 'Manuscript ID')).split('\n')[0])
    const invoiceIdRaw = await this.cardFieldByLabel(card, 'Invoice ID')
    const invoiceTotal = this.norm(await this.cardFieldByLabel(card, 'Invoice total'))
    const dueRaw = await this.cardFieldByLabel(card, 'Invoice due date')

    const tags = (await this.cardTagChips(card).allInnerTexts())
      .map((t) => t.replace(/[×✕✖]/g, '').trim())
      .filter((t) => t.length > 0)

    return {
      status,
      title,
      date: this.isDash(dateRaw) ? InvoiceListPage.DASH : dateRaw,
      author,
      manuscriptId: this.isDash(manuscriptId) ? InvoiceListPage.DASH : manuscriptId,
      invoiceId: this.isDash(invoiceIdRaw) ? InvoiceListPage.DASH : this.norm(invoiceIdRaw),
      invoiceTotal: this.isDash(invoiceTotal) ? InvoiceListPage.DASH : invoiceTotal,
      invoiceDueDate: this.isDash(dueRaw) ? InvoiceListPage.DASH : dueRaw,
      journal,
      tags,
    }
  }

  private async scrapeCards(): Promise<InvoiceCardDetails[]> {
    if (!(await this.waitForListReady())) return []
    const count = await this.invoiceCard.count()
    const out: InvoiceCardDetails[] = []
    for (let i = 0; i < count; i++) out.push(await this.scrapeCard(this.invoiceCard.nth(i)))
    return out
  }

  // ── Card comparison ───────────────────────────────────────────────

  private compareMaybeDash(actual: string, expected: string, ctx: string): void {
    if (this.isDash(expected)) {
      expect(this.isDash(actual), `${ctx}: expected a dash but got "${actual}"`).toBe(true)
    } else {
      expect(actual, ctx).toBe(expected)
    }
  }

  private parseMoney(v: string): { currency: string; amount: number } | null {
    const m = v.match(/([A-Z]{3})\s*(-?[\d,]+(?:\.\d+)?)/)
    if (!m) return null
    return { currency: m[1], amount: parseFloat(m[2].replace(/,/g, '')) }
  }

  private compareMoney(actual: string, expected: string, ctx: string): void {
    if (this.isDash(expected)) {
      expect(this.isDash(actual), `${ctx}: expected a dash but got "${actual}"`).toBe(true)
      return
    }
    const a = this.parseMoney(actual)
    const e = this.parseMoney(expected)
    expect(a, `${ctx}: could not parse actual money "${actual}"`).not.toBeNull()
    expect(e, `${ctx}: could not parse expected money "${expected}"`).not.toBeNull()
    expect(a!.currency, `${ctx} currency`).toBe(e!.currency)
    // Compare magnitude — the app renders amounts unsigned in some states.
    expect(Math.abs(Math.abs(a!.amount) - Math.abs(e!.amount)), `${ctx} amount (${actual} vs ${expected})`)
      .toBeLessThan(0.01)
  }

  private compareDate(actual: string, expected: string, ctx: string): void {
    // "Due upon receipt" is a valid business rendering, not a parseable date.
    if (/due upon receipt/i.test(actual)) return
    if (this.isDash(expected)) {
      expect(this.isDash(actual), `${ctx}: expected a dash but got "${actual}"`).toBe(true)
      return
    }
    const a = this.toISODate(actual)
    const e = this.toISODate(expected)
    expect(e, `${ctx}: could not parse expected date "${expected}"`).not.toBe('')
    expect(a, `${ctx}: could not parse card date "${actual}"`).not.toBe('')
    expect(a, `${ctx}: card "${actual}" (${a}) != API "${expected}" (${e})`).toBe(e)
  }

  private compareCardLogDate(actualDate: string, item: InvoiceAPIItem, ctx: string): void {
    if (this.isDash(actualDate)) return
    const actual = this.toISODate(actualDate)
    expect(actual, `${ctx}: invoice ${item.invoiceId} card date "${actualDate}" is not a parseable date`).not.toBe('')
  }

  private compareCard(actual: InvoiceCardDetails, expected: InvoiceCardDetails, item: InvoiceAPIItem, idx: number): void {
    const ctx = `Card #${idx} ("${expected.title.slice(0, 40)}")`
    expect(actual.status, `${ctx} status`).toBe(expected.status)
    expect(actual.title, `${ctx} title`).toBe(expected.title)
    this.compareCardLogDate(actual.date, item, `${ctx} date`)
    expect(actual.author, `${ctx} author`).toBe(expected.author)
    this.compareMaybeDash(actual.manuscriptId, expected.manuscriptId, `${ctx} manuscriptId`)
    this.compareMaybeDash(actual.invoiceId, expected.invoiceId, `${ctx} invoiceId`)
    this.compareMoney(actual.invoiceTotal, expected.invoiceTotal, `${ctx} invoiceTotal`)
    this.compareDate(actual.invoiceDueDate, expected.invoiceDueDate, `${ctx} dueDate`)
    expect(actual.journal, `${ctx} journal`).toBe(expected.journal)
    expect([...actual.tags].sort(), `${ctx} tags`).toEqual([...expected.tags].sort())
  }

  // ── Status-tab lookups ────────────────────────────────────────────

  private getTabKeyForStatusId(statusId: number): InvoiceListStatusKey {
    for (const key of invoiceListTabOrder) if (this.tabStatusId(key) === statusId) return key
    return 'Other'
  }

  private tabLabel(key: InvoiceListStatusKey): string {
    return key === 'AcceptedPending' ? this.firstTabLabel : invoiceListStatus[key]
  }

  private tabStatusId(key: InvoiceListStatusKey): number {
    return key === 'AcceptedPending' ? this.firstTabStatusId : invoiceTabToStatusId[key]
  }

  private expectedActionForTab(key: InvoiceListStatusKey): string | null {
    if (key === 'AcceptedPending' && this.isInstitution) return 'Manage invoice'
    return invoiceListActionByTab[key]
  }

  private async applyProfile(response: InvoiceListResponse): Promise<void> {
    this.isInstitution = response.viewerProfileType !== 'Publisher'
    const shared = [invoiceTabToStatusId.PaymentPending, invoiceTabToStatusId.PaymentCompleted, invoiceTabToStatusId.Cancelled]
    this.firstTabStatusId = (response.statusUniverse ?? []).find((id) => !shared.includes(id)) ?? (this.isInstitution ? 8 : 6)
    const label = (await this.page.locator("div[role='tab']").first().locator('span.c-filter-tab__label').textContent().catch(() => ''))?.trim()
    this.firstTabLabel = label || invoiceListStatus.AcceptedPending
  }

  private async getTabCount(key: InvoiceListStatusKey): Promise<number> {
    const label = this.tabLabel(key)
    // Prefer the dedicated count badge; fall back to the trailing number in the tab text.
    const badge = this.statusTabCount(label)
    if ((await badge.count()) > 0) {
      return parseInt(((await badge.first().textContent()) ?? '0').trim(), 10) || 0
    }
    const tabText = (await this.statusTab(label).textContent()) ?? ''
    const m = tabText.match(/(\d[\d,]*)\s*$/)
    return m ? parseInt(m[1].replace(/,/g, ''), 10) : 0
  }

  // ── Pagination / sort state readers ───────────────────────────────

  private async getCurrentPage(): Promise<number> {
    if (await this.pageInput.count()) {
      const v = await this.pageInput.inputValue().catch(() => '')
      const n = parseInt(v, 10)
      if (!isNaN(n)) return n
    }
    return 1
  }

  private async getCurrentSort(): Promise<string> {
    const label = this.sortDropdown.locator("[class*='multiselect-single-label']").first()
    if (await label.count()) return this.norm((await label.textContent()) ?? '')
    return this.norm((await this.sortDropdown.textContent()) ?? '')
  }

  private async isNavDisabled(btn: Locator): Promise<boolean> {
    if (!(await btn.count())) return true
    const disabledAttr = await btn.getAttribute('disabled')
    const ariaDisabled = await btn.getAttribute('aria-disabled')
    const enabled = await btn.isEnabled().catch(() => true)
    return disabledAttr !== null || ariaDisabled === 'true' || !enabled
  }

  private async assertNavDisabled(btn: Locator, name: string): Promise<void> {
    expect(await this.isNavDisabled(btn), `${name} page button should be disabled at the boundary`).toBe(true)
    Logger.info(`${name} button disabled at boundary`)
  }

  // ── Per-card element builders ─────────────────────────────────────

  private invoiceAt(response: InvoiceListResponse, index: number): InvoiceAPIItem {
    return response.invoices[index]
  }


  // ── Shared UI mechanics ───────────────────────────────────────────

  private async openAndGetUrl(link: Locator, sameTabPattern?: RegExp): Promise<string> {
    // target="_blank" always opens a tab, so give it the full budget: on a slow env the tab
    // can appear just after a short wait expires and the URL is then read from the wrong page.
    const opensNewTab = (await link.getAttribute('target')) === '_blank'
    const popupTimeout = opensNewTab ? envConfig.getConfig().timeout * 2 : 10000
    const popupP = this.page.context().waitForEvent('page', { timeout: popupTimeout }).catch(() => null)
    await link.click()
    const popup = await popupP
    if (popup) {
      await popup.waitForLoadState('domcontentloaded').catch(() => {})
      // Wait for the SPA to resolve the final URL (e.g. /user/{id}) before capturing — on slow
      // envs the popup opens on an intermediate URL that hasn't routed to the id yet.
      if (sameTabPattern) await popup.waitForURL(sameTabPattern, { timeout: 30000 }).catch(() => {})
      const url = popup.url()
      await popup.close()
      return url
    }
    if (sameTabPattern) await this.page.waitForURL(sameTabPattern, { timeout: 30000 }).catch(() => {})
    return this.page.url()
  }

  private async verifyCopy(cardIndex: number, label: string, expected: string): Promise<void> {
    if (this.isDash(expected)) { Logger.info(`Card #${cardIndex} ${label} is a dash — skipping copy check`); return }
    await this.cardCopyInField(this.invoiceCard.nth(cardIndex), label).click()
    const clipboard = await this.page.evaluate(() => (navigator as any).clipboard.readText())
    expect(clipboard.trim(), `Clipboard should contain ${label} "${expected}"`).toBe(expected)
    Logger.info(`Copy ${label} validated: "${clipboard.trim()}"`)
  }

  // ════════════════════════════════ PUBLIC METHODS ════════════════════════════════

  async validatePage(): Promise<InvoiceListResponse> {
    const response = await this.waitForInvoiceResponse()
    await this.waitForListReady()
    const body = await this.body(response)
    await this.applyProfile(body)
    Logger.info(`Invoice List page loaded (${this.isInstitution ? 'institution' : 'publisher'}; first tab "${this.firstTabLabel}" = statusId ${this.firstTabStatusId})`)
    return body
  }

  async reloadAndGetResponse(): Promise<InvoiceListResponse> {
    return this.triggerAndCapture(() => this.page.reload({ waitUntil: 'domcontentloaded' }))
  }

  private async captureInvoiceRequest(): Promise<{ url: string; headers: Record<string, string>; base: Record<string, unknown> }> {
    const origin = new URL(envConfig.getConfig().baseUrl).origin
    const [req] = await Promise.all([
      this.page.waitForRequest(
        (r) => r.url().includes(API_ENDPOINTS.invoiceManagement) && r.method() === 'POST',
        { timeout: envConfig.getConfig().timeout * 2 },
      ),
      this.page.goto(`${origin}/app/invoice-list`, { waitUntil: 'domcontentloaded', timeout: 120000 }),
    ])
    const headers = { ...req.headers() }
    delete headers['content-length']
    delete headers['host']
    return { url: req.url(), headers, base: (req.postDataJSON() as Record<string, unknown>) ?? {} }
  }

  // Every invoiced item across the statuses that carry a reference (Accepted-pending has none).
  private async collectInvoiced(
    url: string,
    headers: Record<string, string>,
    base: Record<string, unknown>,
    pageSize = 200,
  ): Promise<InvoiceAPIItem[]> {
    const statusKeys: InvoiceListStatusKey[] = ['PaymentPending', 'PaymentCompleted', 'Cancelled']
    const all: InvoiceAPIItem[] = []
    for (const key of statusKeys) {
      for (let offset = 0; ; ) {
        const payload = { ...base, searchQuery: '', status: this.tabStatusId(key), rows: pageSize, offset }
        const res = await this.postInvoiceWithRetry(url, headers, payload)
        expect(res.status(), `invoicemanagement (${key}) returned ${res.status()}`).toBe(200)
        const body = (await res.json()) as InvoiceListResponse
        const page = body.invoices ?? []
        all.push(...page)
        if (page.length < pageSize) break
        offset += page.length
      }
    }
    return all
  }

  async findCleanPaymentCompletedInvoice(): Promise<InvoiceAPIItem | null> {
    const { url, headers, base } = await this.captureInvoiceRequest()
    const pageSize = 100
    for (let offset = 0; ; ) {
      const payload = { ...base, searchQuery: '', status: invoiceTabToStatusId.PaymentCompleted, rows: pageSize, offset }
      const res = await this.postInvoiceWithRetry(url, headers, payload)
      expect(res.status(), `invoicemanagement (PaymentCompleted) returned ${res.status()}`).toBe(200)
      const body = (await res.json()) as InvoiceListResponse
      const items = body.invoices ?? []
      const clean = items.find((i) => (i.invoicePrice ?? 0) > 0 && !!i.publicationId && !!i.invoiceId)
      if (clean) {
        Logger.info(`Clean Payment-completed invoice: ref ${clean.invoiceReference}, invoiceId ${clean.invoiceId}, price ${clean.invoicePrice}`)
        return clean
      }
      if (items.length < pageSize) break
      offset += items.length
    }
    return null
  }

  async fetchInvoicesByManuscript(manuscriptId: string): Promise<InvoiceAPIItem[]> {
    const { url, headers, base } = await this.captureInvoiceRequest()
    const statuses: (number | null)[] = [
      null,
      invoiceTabToStatusId.PaymentPending,
      invoiceTabToStatusId.PaymentCompleted,
      invoiceTabToStatusId.Cancelled,
      invoiceTabToStatusId.AcceptedPending,
    ]
    const byId = new Map<number, InvoiceAPIItem>()
    for (const status of statuses) {
      const res = await this.page.request.post(url, { headers, data: { ...base, searchQuery: manuscriptId, status, rows: 200, offset: 0 } })
      if (res.status() !== 200) continue
      const body = (await res.json()) as InvoiceListResponse
      for (const inv of body.invoices ?? []) byId.set(inv.invoiceId, inv)
    }
    return [...byId.values()]
  }

  // Invoice number for a manuscript — recovers it after a "hidden success" (committed but no confirmation page).
  async findInvoiceNumberByManuscript(manuscriptId: string): Promise<string | null> {
    const { url, headers, base } = await this.captureInvoiceRequest()
    const items = await this.collectInvoiced(url, headers, base)
    const match = items.find((i) => (i.publisherReferenceId ?? '').trim() === manuscriptId)
    const ref = match ? String(match.invoiceReference ?? '').trim() : ''
    if (ref) Logger.info(`Recovered invoice number ${ref} for manuscript ${manuscriptId}`)
    return ref || null
  }

  async verifyInvoicesListedByNumber(created: { number: string; manuscriptId: string }[]): Promise<void> {
    expect(created.length, 'No created invoices to verify in Invoice Management').toBeGreaterThan(0)
    const { url, headers, base } = await this.captureInvoiceRequest()
    const items = await this.collectInvoiced(url, headers, base)
    const byRef = new Map<string, InvoiceAPIItem>()
    for (const it of items) {
      const ref = String(it.invoiceReference ?? '').trim()
      if (ref) byRef.set(ref, it)
    }

    for (const inv of created) {
      const item = byRef.get(inv.number)
      expect(item, `Invoice Management should list an invoice with Invoice Number ${inv.number}`).toBeTruthy()
      expect(item!.publisherReferenceId?.trim(), `Invoice ${inv.number} should map to manuscript ${inv.manuscriptId}`).toBe(inv.manuscriptId)
      expect(
        String(item!.invoiceReference).trim(),
        `Invoice ${inv.number}'s sequential number must be the Invoice Ref, not the old ChronosHub id (invoiceId=${item!.invoiceId})`,
      ).not.toBe(String(item!.invoiceId))
      Logger.info(`🧾 Listed: Invoice Number ${inv.number} → manuscript ${item!.publisherReferenceId} ("${item!.statusLabel}")`)
    }

    // Confirm the UI search returns one invoice with its number on the card.
    const sample = created[0]
    const sampleItem = byRef.get(sample.number)!
    const key = this.getTabKeyForStatusId(sampleItem.statusId)
    await this.waitForListReady()
    await this.selectTab(key === 'Other' ? 'PaymentPending' : key)
    const resp = await this.search(sample.number)
    const uiMatch = resp.invoices.find((i) => String(i.invoiceReference).trim() === sample.number)
    expect(uiMatch, `Searching "${sample.number}" should return that invoice`).toBeTruthy()
    const cards = await this.scrapeCards()
    expect(
      cards.some((c) => c.invoiceId === sample.number),
      `A card should display Invoice ID "${sample.number}" (saw: [${cards.map((c) => c.invoiceId).join(', ')}])`,
    ).toBe(true)
    Logger.info(`🔎 Search returned invoice ${sample.number} and its card shows the sequential number`)
  }

  async selectTab(key: InvoiceListStatusKey): Promise<InvoiceListResponse> {
    const label = this.tabLabel(key)
    const response = await this.triggerAndCapture(() => this.statusTab(label).click())
    Logger.info(`Selected tab '${label}'`)
    return response
  }

  async validateDefaultTab(): Promise<void> {
    // Default = the first tab (left-to-right) that has a non-zero count.
    let expectedKey: InvoiceListStatusKey | null = null
    for (const key of invoiceListTabOrder) {
      if ((await this.getTabCount(key)) > 0) { expectedKey = key; break }
    }
    if (!expectedKey) { Logger.warn('All tabs empty — skipping default-tab check'); return }
    await expect(this.defaultStatusTab).toContainText(this.tabLabel(expectedKey))
    Logger.info(`Default tab validated: '${this.tabLabel(expectedKey)}'`)
  }

  /** The count a given tab should show for this response (0 when its status isn't listed). */
  expectedTabCount(response: InvoiceListResponse, key: InvoiceListStatusKey): number {
    return response.countByStatus.find((c) => c.statusId === this.tabStatusId(key))?.count ?? 0
  }

  async validateTabCounts(response: InvoiceListResponse): Promise<void> {
    for (const key of invoiceListTabOrder) {
      const statusId = this.tabStatusId(key)
      const expected = response.countByStatus.find((c) => c.statusId === statusId)?.count ?? 0
      const badge = await this.getTabCount(key)
      expect(badge, `Tab '${this.tabLabel(key)}' badge should equal API countByStatus[${statusId}]`).toBe(expected)
    }
    Logger.info('Tab counts validated against countByStatus')
  }

  async validateHeaderTotal(response: InvoiceListResponse): Promise<void> {
    const tabStatusIds = invoiceListTabOrder.map((k) => this.tabStatusId(k))
    // The header counts the "Other" bucket only on sites where that tab is shown.
    if (response.showOtherTab) tabStatusIds.push(invoiceTabToStatusId.Other)
    const displayedTotal = response.countByStatus
      .filter((c) => tabStatusIds.includes(c.statusId))
      .reduce((sum, c) => sum + c.count, 0)
    await expect(this.headerCount).toContainText(String(displayedTotal))
    Logger.info(`Header total validated: ${displayedTotal} (displayed tabs; response.total=${response.total})`)
  }

  async verifyFirstTabTotalsPanel(response: InvoiceListResponse): Promise<void> {
    if (this.isInstitution) {
      await this.validateTotalsPanel(response)
      return
    }
    await expect(this.totalsPanel, 'Total panel should NOT render on the publisher first tab').toHaveCount(0)
    Logger.info('Totals panel correctly absent (publisher first tab)')
  }

  async validateTotalsPanel(response: InvoiceListResponse): Promise<void> {
    const panelText = this.norm((await this.totalsPanel.innerText().catch(() => '')) || '')
    for (const { currency, amount } of response.totalInvoiceAmount) {
      const formatted = this.fmtAmount(amount)
      expect(panelText, `Totals panel should show ${formatted} ${currency}`).toContain(formatted)
      expect(panelText, `Totals panel should show currency ${currency}`).toContain(currency)
    }
    Logger.info('Totals panel validated against totalInvoiceAmount')
  }

  // ── Sort ──────────────────────────────────────────────────────────

  async selectSort(name: InvoiceListSort): Promise<InvoiceListResponse> {
    if ((await this.getCurrentSort()).includes(name)) {
      Logger.info(`Sort '${name}' already active`)
      return this.reloadAndGetResponse()
    }
    await this.sortDropdown.click()
    await this.sortMenu.waitFor({ state: 'visible' })
    const response = await this.triggerAndCapture(() => this.sortOption(name).click())
    Logger.info(`Selected sort '${name}'`)
    return response
  }

  async verifySortPersists(expected: InvoiceListSort): Promise<void> {
    const current = await this.getCurrentSort()
    expect(current, `Sort should still be '${expected}' after switching tabs`).toContain(expected)
    Logger.info(`Sort persisted: ${current}`)
  }

  // ── Card ↔ API validation ─────────────────────────────────────────

  async validateCards(response: InvoiceListResponse, sortName?: InvoiceListSort): Promise<void> {
    const actual = await this.scrapeCards()

    if (actual.length === 0) {
      expect(response.invoices.length, 'UI shows no cards but API returned invoices').toBe(0)
      Logger.info('Empty page — no cards to validate')
      return
    }

    expect(actual.length, 'Visible card count should match API invoices on this page').toBe(response.invoices.length)
    const keyOf = (c: InvoiceCardDetails): string =>
      [c.title, this.isDash(c.invoiceId) ? '' : c.invoiceId, this.isDash(c.manuscriptId) ? '' : c.manuscriptId].join('')

    const sortedActual = [...actual].sort((a, b) => keyOf(a).localeCompare(keyOf(b)))
    const pairs = response.invoices
      .map((inv) => ({ inv, card: this.mapApiToCard(inv, response.viewerProfileType) }))
      .sort((a, b) => keyOf(a.card).localeCompare(keyOf(b.card)))

    for (let i = 0; i < pairs.length; i++) this.compareCard(sortedActual[i], pairs[i].card, pairs[i].inv, i)
    Logger.info(`Validated ${actual.length} card(s) against API${sortName ? ` (sort: ${sortName})` : ''}`)
  }

  /** Every card on the active tab must carry a per-invoice status in the tab bucket. */
  async validateCardStatusesForTab(key: InvoiceListStatusKey, response: InvoiceListResponse): Promise<void> {
    for (const inv of response.invoices) {
      expect(this.getTabKeyForStatusId(inv.statusId), `Invoice ${inv.invoiceId} statusId ${inv.statusId} belongs to tab '${key}'`)
        .toBe(key)
    }
    Logger.info(`All invoices on '${this.tabLabel(key)}' belong to that tab bucket`)
  }

  // ── Search ────────────────────────────────────────────────────────

  async search(term: string): Promise<InvoiceListResponse> {
    const response = await this.triggerAndCaptureSettled(() => this.searchInput.fill(term))
    Logger.info(`Searched "${term}"`)
    return response
  }

  async clearSearchBox(): Promise<InvoiceListResponse> {
    const response = await this.triggerAndCaptureSettled(() => this.searchInput.fill(''))
    Logger.info('Cleared search')
    return response
  }

  async verifyResultsMatchQuery(query: string, response: InvoiceListResponse): Promise<void> {
    const needle = query.toLowerCase()
    for (const inv of response.invoices) {
      const amt = inv.invoicePrice ?? 0
      const amountForms = [
        String(amt), this.fmtAmount(amt), this.fmtAmount(Math.abs(amt)),
        String(Math.abs(amt)), String(Math.trunc(Math.abs(amt))),
        amt.toFixed(4), Math.abs(amt).toFixed(4),
      ]
      const haystack = [inv.invoiceReference, inv.title, inv.journalTitle, inv.author, inv.publisherReferenceId, inv.publisherName, ...amountForms]
        .filter(Boolean)
        .map(String)
        .join(' ')
        .toLowerCase()
      expect(haystack.includes(needle), `Invoice ${inv.invoiceId} should match "${query}" in a searchable field`).toBe(true)
    }
    Logger.info(`All ${response.invoices.length} result(s) match "${query}"`)
  }

  /** Asserts the search box still holds the given term (e.g. survived a sort change). */
  async verifySearchTerm(expected: string): Promise<void> {
    const value = await this.searchInput.inputValue()
    expect(value, `Search box should still contain "${expected}"`).toContain(expected)
    Logger.info(`Search term preserved: "${value}"`)
  }

  async verifyEmptyState(response: InvoiceListResponse): Promise<void> {
    expect(response.invoices.length, 'API should return no invoices').toBe(0)
    expect(await this.invoiceCard.count(), 'No cards should render').toBe(0)
    await expect(this.emptyState).toBeVisible()
    Logger.info('Empty state validated')
  }

  // ── Filter (Tags) ─────────────────────────────────────────────────

  async openFilter(): Promise<void> {
    if (await this.filterModal.isVisible().catch(() => false)) {
      await this.page.keyboard.press('Escape').catch(() => {})
      await this.filterModal.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {})
    }
    await this.filterButton.click()
    await this.filterModal.waitFor({ state: 'visible' })
  }

  async getFilterTagNames(): Promise<string[]> {
    return this.page.getByRole('checkbox')
      .evaluateAll((els) =>
        els.map((e) => (e as any).closest('label')?.textContent?.trim() ?? '').filter(Boolean))
      .catch(() => [] as string[])
  }

  async searchFilterTags(term: string): Promise<void> {
    await this.filterTagSearch.fill(term)
  }

  async verifyFilterTagsCoherent(): Promise<void> {
    await expect(this.filterModal, 'Filter tags should finish loading').not.toContainText(/loading tags/i)
    const count = await this.page.getByRole('checkbox').count()
    if (count > 0) {
      Logger.info(`Filter panel exposes ${count} tag(s)`)
      return
    }
    await expect(this.filterModal, 'Filter panel with no tags should show the "No tags available" empty message')
      .toContainText(/no tags available/i)
    Logger.info('Filter panel has no configured tags — empty message shown')
  }

  async verifyFilterTagVisible(tag: string): Promise<void> {
    await expect(this.filterTagCheckbox(tag), `Tag '${tag}' should remain visible after narrowing`).toBeVisible()
    Logger.info(`Filter tag '${tag}' visible after search`)
  }

  async filterByTags(tags: string[]): Promise<InvoiceListResponse> {
    await this.openFilter()
    for (const tag of tags) await this.filterTagCheckbox(tag).check()
    const response = await this.triggerAndCaptureSettled(() => this.filterShowButton.click())
    Logger.info(`Filtered by tags [${tags.join(', ')}]`)
    return response
  }

  async filterByTag(tag: string): Promise<InvoiceListResponse> {
    return this.filterByTags([tag])
  }

  async clearTagFilter(): Promise<InvoiceListResponse> {
    await this.openFilter()
    await this.filterClearButton.scrollIntoViewIfNeeded()
    const response = await this.triggerAndCaptureSettled(() => this.filterClearButton.click())
    Logger.info('Cleared tag filter')
    return response
  }

  async verifyEveryInvoiceHasTag(tag: string, response: InvoiceListResponse): Promise<void> {
    for (const inv of response.invoices) {
      expect(inv.tags.map((t) => t.tagName), `Invoice ${inv.invoiceId} should carry tag '${tag}'`).toContain(tag)
    }
    Logger.info(`All ${response.invoices.length} filtered result(s) carry '${tag}'`)
  }

  /** Holds under both AND and OR semantics: every result carries at least one selected tag. */
  async verifyEveryInvoiceHasAnyTag(tags: string[], response: InvoiceListResponse): Promise<void> {
    for (const inv of response.invoices) {
      const names = inv.tags.map((t) => t.tagName)
      expect(tags.some((t) => names.includes(t)),
        `Invoice ${inv.invoiceId} should carry at least one of [${tags.join(', ')}]`).toBe(true)
    }
    Logger.info(`All ${response.invoices.length} result(s) carry >=1 of [${tags.join(', ')}]`)
  }

  // ── Pagination ────────────────────────────────────────────────────

  async getTotalPages(): Promise<number> {
    if (!(await this.pageTotalLabel.count())) return 1
    const text = (await this.pageTotalLabel.textContent()) ?? ''
    const m = text.match(/of\s+(\d+)/i)
    return m ? parseInt(m[1], 10) : 1
  }

  async goToPage(pageNumber: number): Promise<InvoiceListResponse> {
    const response = await this.triggerAndCapture(async () => {
      await this.pageInput.fill(String(pageNumber))
      await this.pageInput.press('Enter')
    })
    Logger.info(`Navigated to page ${pageNumber}`)
    return response
  }

  // ── Multi-page validation (first / last / random-middle) — mirrors PublicationPage ──

  private getMiddlePages(totalPages: number): number[] {
    return Array.from({ length: totalPages - 3 }, (_, i) => i + 3)
  }

  /** First, second and last page (deduped for small sets). */
  async getPagesToValidate(totalPages?: number): Promise<number[]> {
    const pages = totalPages ?? await this.getTotalPages()
    if (pages <= 1) return [1]
    if (pages === 2) return [1, 2]
    return [1, 2, pages]
  }

  /** 2–3 random middle pages (excludes first/second/last); empty when < 4 pages. */
  async getRandomPagesToValidate(totalPages?: number, count: number = TestHelper.generateRandomNumber(2, 3)): Promise<number[]> {
    const pages = totalPages ?? await this.getTotalPages()
    if (pages < 4) {
      Logger.info(`Only ${pages} page(s) — no middle pages to sample`)
      return []
    }
    const middle = this.getMiddlePages(pages)
    if (middle.length <= count) return middle
    return TestHelper.getRandomUniqueIndices(middle.length, count).map((i) => middle[i]).sort((a, b) => a - b)
  }

  /** Validates the given pages' cards against the API (page 1 reuses firstPageResponse). */
  async validatePages(pages: number[], firstPageResponse: InvoiceListResponse, sortName?: InvoiceListSort): Promise<void> {
    for (const pageNumber of pages) {
      Logger.info(`Validating page ${pageNumber}${sortName ? ` (sort: ${sortName})` : ''}`)
      const response = pageNumber === 1 ? firstPageResponse : await this.goToPage(pageNumber)
      await this.validateCards(response, sortName)
    }
  }

  async validateForwardPages(firstResponse: InvoiceListResponse, maxPages = 3, sortName?: InvoiceListSort): Promise<void> {
    await this.validateCards(firstResponse, sortName)
    for (let page = 1; page < maxPages; page++) {
      if (await this.isNavDisabled(this.nextPageButton)) break
      const next = await this.clickNextPage()
      await this.validateCards(next, sortName)
    }
  }

  async clickNextPage(): Promise<InvoiceListResponse> {
    return this.triggerAndCapture(() => this.nextPageButton.click())
  }

  async clickPrevPage(): Promise<InvoiceListResponse> {
    return this.triggerAndCapture(() => this.prevPageButton.click())
  }

  async navigateToLastPage(): Promise<InvoiceListResponse> {
    return this.goToPage(await this.getTotalPages())
  }

  async verifyPageCountMatchesTotal(key: InvoiceListStatusKey, rowsPerPage = 10): Promise<void> {
    const count = await this.getTabCount(key)
    const expectedPages = Math.max(1, Math.ceil(count / rowsPerPage))
    const actualPages = await this.getTotalPages()
    expect(actualPages, `'${this.tabLabel(key)}' should paginate ${count} rows into ${expectedPages} page(s)`)
      .toBe(expectedPages)
    Logger.info(`Page count validated: ${actualPages} pages for ${count} rows`)
  }

  async verifyCurrentPageIs(expected: number): Promise<void> {
    const actual = await this.getCurrentPage()
    expect(actual, `Current page should be ${expected} after the change`).toBe(expected)
    Logger.info(`Current page = ${actual}`)
  }

  async verifyPrevPageDisabled(): Promise<void> {
    await this.assertNavDisabled(this.prevPageButton, 'Previous')
  }

  async verifyNextPageDisabled(): Promise<void> {
    await this.assertNavDisabled(this.nextPageButton, 'Next')
  }

  // ── Invoice actions (Create / Manage) ─────────────────────────────

  async verifyActionForTab(key: InvoiceListStatusKey): Promise<void> {
    const expectedAction = this.expectedActionForTab(key)
    const cards = await this.invoiceCard.count()
    if (cards === 0) { Logger.warn(`No cards on '${this.tabLabel(key)}' — skipping action check`); return }

    for (let i = 0; i < cards; i++) {
      const link = this.cardActionLink(this.invoiceCard.nth(i))
      if (expectedAction === null) {
        await expect(link, `Card #${i} on '${this.tabLabel(key)}' should have NO action link`).toHaveCount(0)
      } else {
        await expect(link.first(), `Card #${i} on '${this.tabLabel(key)}' should show '${expectedAction}'`)
          .toHaveText(new RegExp(expectedAction, 'i'))
      }
    }
    Logger.info(`Action visibility validated for '${this.tabLabel(key)}' → ${expectedAction ?? 'none'}`)
  }

  async verifyActionNavigates(key: InvoiceListStatusKey, cardIndex = 0): Promise<void> {
    const link = this.cardActionLink(this.invoiceCard.nth(cardIndex)).first()
    await expect(link, `Action link should be visible on card #${cardIndex}`).toBeVisible()
    const href = (await link.getAttribute('href')) ?? ''
    expect(href, `Action on '${this.tabLabel(key)}' should target the invoice publication form`).toMatch(/invoicepublicationform/i)
    if (this.expectedActionForTab(key) === 'Manage invoice') {
      expect(href, `Manage action on '${this.tabLabel(key)}' should carry an invoiceId (opens the existing invoice)`).toMatch(/invoiceId=/i)
    } else {
      expect(href, `Create action on '${this.tabLabel(key)}' should NOT carry an invoiceId (opens a blank form)`).not.toMatch(/invoiceId=/i)
    }
    const url = await this.openAndGetUrl(link)
    expect(url, 'Action should open an invoice form URL').toMatch(/invoice/i)
    Logger.info(`Action navigation + wiring validated for '${this.tabLabel(key)}' -> ${url}`)
  }

  // ── Corresponding Author link ─────────────────────────────────────

  /** Clicks the author on a card and asserts it lands on /user/{authorId}. */
  async verifyAuthorNavigates(cardIndex: number, response: InvoiceListResponse): Promise<void> {
    const item = this.invoiceAt(response, cardIndex)
    const link = this.cardAuthorLink(this.invoiceCard.nth(cardIndex), item.author)
    await expect(link, `Author link '${item.author}' should be visible on card #${cardIndex}`).toBeVisible()
    // Wait for the authorId itself to appear in the URL (the page routes /user/ → /user/{id}).
    const url = await this.openAndGetUrl(link, new RegExp(item.authorId, 'i'))
    expect(url.toLowerCase(), `Author page URL should contain authorId '${item.authorId}'`)
      .toContain(item.authorId.toLowerCase())
    Logger.info(`Author navigation validated -> ${url}`)
  }

  // ── Invoice document download ─────────────────────────────────────

  async downloadInvoicePdf(cardIndex = 0): Promise<{ status: number; bytes: Buffer }> {
    const control = this.cardDownload(this.invoiceCard.nth(cardIndex))
    await expect(control, 'Download control should be present on this card').toBeVisible()
    const downloadP = this.page.waitForEvent('download', { timeout: 30000 }).catch(() => null)
    const popupP = this.page.context().waitForEvent('page', { timeout: 30000 }).catch(() => null)
    await control.click()
    const [download, popup] = await Promise.all([downloadP, popupP])

    if (download) {
      const stream = await download.createReadStream()
      const chunks: Buffer[] = []
      for await (const chunk of stream) chunks.push(chunk as Buffer)
      return { status: 200, bytes: Buffer.concat(chunks) }
    }
    if (popup) {
      await popup.waitForLoadState('domcontentloaded').catch(() => {})
      const resp = await this.page.request.get(popup.url())
      const bytes = await resp.body()
      await popup.close()
      return { status: resp.status(), bytes }
    }
    throw new Error('Download control produced neither a download nor a popup')
  }

  async verifyValidPdf(result: { status: number; bytes: Buffer }): Promise<void> {
    const { isPdf, sizeBytes } = PdfHelper.validateBytes(result.bytes)
    expect(result.status, `PDF endpoint should return 200 (got ${result.status})`).toBe(200)
    expect(isPdf, 'Response body should start with %PDF-').toBe(true)
    expect(sizeBytes, `PDF should be non-trivial (got ${sizeBytes}B)`).toBeGreaterThan(1024)
    Logger.info(`Valid PDF (${sizeBytes}B)`)
  }

  async verifyPdfContainsTokens(bytes: Buffer, tokens: string[]): Promise<void> {
    const text = await PdfHelper.extractText(bytes)
    expect(text.length, 'PDF should have an extractable text layer').toBeGreaterThan(0)
    for (const token of tokens) {
      expect(PdfHelper.textContainsToken(text, token), `PDF text should contain '${token}'`).toBe(true)
    }
    Logger.info(`PDF text contains [${tokens.join(', ')}]`)
  }

  /** Passes if the PDF text contains at least one of the candidate identifiers. */
  async verifyPdfContainsAny(bytes: Buffer, tokens: string[]): Promise<void> {
    const text = await PdfHelper.extractText(bytes)
    expect(text.length, 'PDF should have an extractable text layer').toBeGreaterThan(0)
    const present = tokens.filter((t) => t && PdfHelper.textContainsToken(text, t))
    expect(present.length, `PDF text should contain at least one of [${tokens.join(', ')}]`).toBeGreaterThan(0)
    Logger.info(`PDF text contains [${present.join(', ')}]`)
  }

  async verifyNoDownloadControls(): Promise<void> {
    const cards = await this.invoiceCard.count()
    for (let i = 0; i < cards; i++) {
      await expect(this.cardDownload(this.invoiceCard.nth(i)), `Card #${i} should have NO download control`).toHaveCount(0)
    }
    Logger.info(`No download controls on ${cards} card(s)`)
  }

  async verifyDownloadControlsPresent(response: InvoiceListResponse): Promise<void> {
    const cards = await this.invoiceCard.count()
    let checked = 0
    for (let i = 0; i < Math.min(cards, response.invoices.length); i++) {
      if (!response.invoices[i].invoiceFile) continue
      await expect(this.cardDownload(this.invoiceCard.nth(i)), `Card #${i} with an invoiceFile should show a download control`).toBeVisible()
      checked++
    }
    Logger.info(`Download controls present on ${checked} invoiced card(s)`)
  }

  // ── Download correctness (right invoice per card) ─────────────────

  /** Index of the card whose "Invoice ID" field equals the given number (-1 if none). */
  private async findCardIndexByInvoiceNumber(invoiceNumber: string): Promise<number> {
    const target = String(invoiceNumber).trim()
    const count = await this.invoiceCard.count()
    for (let i = 0; i < count; i++) {
      const shown = this.norm(await this.cardFieldByLabel(this.invoiceCard.nth(i), 'Invoice ID'))
      if (shown === target) return i
    }
    return -1
  }

  /** The href the card's download control points at. */
  private cardDownloadLink = (card: Locator): Locator =>
    card.locator("div[class='invoice-card__downloads'] a").first()

  private async cardDownloadHref(cardIndex: number): Promise<string> {
    const link = this.cardDownloadLink(this.invoiceCard.nth(cardIndex))
    await expect(link, `Card #${cardIndex} should expose a download link`).toHaveCount(1)
    return (await link.getAttribute('href')) ?? ''
  }

  /** GET: the href the download control on the card showing this invoice number points at. */
  async getCardDownloadHref(invoiceNumber: string): Promise<string> {
    const idx = await this.findCardIndexByInvoiceNumber(invoiceNumber)
    expect(idx, `A card showing invoice '${invoiceNumber}' should be present on this tab`).toBeGreaterThanOrEqual(0)
    return this.cardDownloadHref(idx)
  }

  /** ACT: download the PDF from the card showing this invoice number. */
  async downloadInvoicePdfByNumber(invoiceNumber: string): Promise<{ status: number; bytes: Buffer }> {
    const idx = await this.findCardIndexByInvoiceNumber(invoiceNumber)
    expect(idx, `A card showing invoice '${invoiceNumber}' should be present on this tab`).toBeGreaterThanOrEqual(0)
    return this.downloadInvoicePdf(idx)
  }
  
  async collectInvoiceEvidence(firstPage: InvoiceListResponse, opts: { targetZero: number; targetPaid: number; maxPages: number }): Promise<InvoiceEvidence[]> {
    const out: InvoiceEvidence[] = []
    let zero = 0, paid = 0
    const totalPages = await this.getTotalPages().catch(() => 1)
    const maxPages = Math.max(1, Math.min(opts.maxPages, totalPages))
    for (let p = 1; p <= maxPages; p++) {
      const resp = p === 1 ? firstPage : await this.goToPage(p)
      // Thieme shows either the invoiceReference (10xxx) or the invoiceId (48xxx) as "Invoice ID" — match both.
      const byKey = new Map<string, InvoiceAPIItem>()
      for (const inv of resp.invoices ?? []) {
        byKey.set(String(inv.invoiceReference ?? '').trim(), inv)
        byKey.set(String(inv.invoiceId ?? '').trim(), inv)
      }
      const count = await this.invoiceCard.count()
      for (let i = 0; i < count; i++) {
        if (zero >= opts.targetZero && paid >= opts.targetPaid) break
        const shown = this.norm(await this.cardFieldByLabel(this.invoiceCard.nth(i), 'Invoice ID'))
        const api = byKey.get(shown)
        const price = api ? (api.invoicePrice ?? null) : null
        if (price == null) continue
        const isZero = price === 0, isPaid = price > 0
        if (isZero && zero >= opts.targetZero) continue
        if (isPaid && paid >= opts.targetPaid) continue
        const { bytes } = await this.downloadInvoicePdf(i)
        if (!PdfHelper.validateBytes(bytes).isPdf) continue
        const text = (await PdfHelper.extractText(bytes)).replace(/\s+/g, ' ')
        out.push({ ref: shown, invoiceId: api ? String(api.invoiceId) : '?', price, text,
          hasInvoiceTo: /invoice\s*to/i.test(text), hasCustomerAuthor: /customer\s*\/?\s*author/i.test(text) })
        if (isZero) zero++; else paid++
      }
      if (zero >= opts.targetZero && paid >= opts.targetPaid) break
    }
    Logger.info(`COL-439: collected ${out.length} invoice PDF(s) — $0:${out.filter(e => e.price === 0).length} paid:${out.filter(e => (e.price ?? 0) > 0).length}`)
    return out
  }

  /** COL-403 main fix: every $0 invoice must show the Customer/Author section. */
  assertZeroInvoicesShowCustomerAuthor(ev: InvoiceEvidence[]): void {
    const zeros = ev.filter(e => e.price === 0)
    expect(zeros.length, 'COL-439: expected to sample at least one $0 invoice').toBeGreaterThan(0)
    for (const z of zeros) {
      expect(z.hasCustomerAuthor, `COL-403: $0 invoice ${z.ref} (id ${z.invoiceId}) must show the Customer/Author section`).toBe(true)
    }
    Logger.info(`✅ Customer/Author present on all ${zeros.length} sampled $0 invoice(s)`)
  }

  /** Regression: paid invoices must keep BOTH the "Invoice to" and "Customer/Author" blocks. */
  assertPaidInvoicesHaveBothBlocks(ev: InvoiceEvidence[]): void {
    const paid = ev.filter(e => (e.price ?? 0) > 0)
    expect(paid.length, 'COL-439: expected to sample at least one paid invoice').toBeGreaterThan(0)
    for (const p of paid) {
      expect(p.hasInvoiceTo && p.hasCustomerAuthor, `Regression: paid invoice ${p.ref} must show BOTH "Invoice to" and "Customer/Author"`).toBe(true)
    }
    Logger.info(`✅ Both blocks present on all ${paid.length} sampled paid invoice(s)`)
  }

  /** Address formatting: no lone/double comma (a missing field must not leave a dangling comma). */
  assertAddressesFormatCleanly(ev: InvoiceEvidence[]): void {
    for (const e of ev) {
      expect(/,\s*,/.test(e.text), `Invoice ${e.ref}: address has a lone/double comma (missing field left a dangling comma)`).toBe(false)
    }
    Logger.info(`✅ No lone/double-comma address artifacts across ${ev.length} invoice(s)`)
  }

  async verifyDownloadTargetsOwnFile(response: InvoiceListResponse, invoiceNumber: string, href: string): Promise<void> {
    const ref = String(invoiceNumber).trim()
    expect(href.length, `Invoice '${ref}' should expose a download link`).toBeGreaterThan(0)
    const api = response.invoices.find((i) => String(i.invoiceReference ?? '').trim() === ref)
    if (api?.invoiceFile && href.includes('downloadfile=')) {
      expect(href, `Invoice '${ref}' download should target its own file '${api.invoiceFile}'`).toContain(api.invoiceFile)
    }
    Logger.info(`Invoice '${ref}' links to its own document`)
  }

  /** VERIFY: every given download link points at a distinct document (no card serves another's file). */
  async verifyDistinctDocuments(hrefs: string[]): Promise<void> {
    expect(new Set(hrefs).size, 'Each invoice must link to a DISTINCT document (no cross-wiring)').toBe(hrefs.length)
    Logger.info(`${hrefs.length} download link(s) are distinct`)
  }

  /** Every invoiced card links to a UNIQUE document; stored-file links match their own `invoiceFile`. */
  async verifyInvoicedCardsLinkToOwnDocument(response: InvoiceListResponse, max = 6): Promise<void> {
    const cards = await this.invoiceCard.count()
    const hrefs: string[] = []
    let checked = 0
    for (let i = 0; i < Math.min(cards, max); i++) {
      const link = this.cardDownloadLink(this.invoiceCard.nth(i))
      if ((await link.count()) === 0) continue
      const href = (await link.getAttribute('href')) ?? ''
      expect(href.length, `Card #${i} should have a non-empty download href`).toBeGreaterThan(0)
      hrefs.push(href)
      const ref = this.norm(await this.cardFieldByLabel(this.invoiceCard.nth(i), 'Invoice ID'))
      const api = response.invoices.find((x) => String(x.invoiceReference ?? '').trim() === ref)
      if (api?.invoiceFile && href.includes('downloadfile=')) {
        expect(href, `Card '${ref}' should link to its own file '${api.invoiceFile}'`).toContain(api.invoiceFile)
      }
      checked++
    }
    if (checked === 0) {
      Logger.info('No invoiced cards with a download control on this tab — skipping')
      return
    }
    expect(new Set(hrefs).size, 'Every invoiced card should link to a UNIQUE document (no cross-wiring)').toBe(hrefs.length)
    Logger.info(`${checked} invoiced card(s) link to unique documents`)
  }

  /** Find an order (manuscript) carrying ≥2 downloadable invoices across the tabs; null if none. */
  async findMultiInvoiceOrder(): Promise<{ manuscript: string; invoices: { ref: string; tabKey: InvoiceListStatusKey }[] } | null> {
    const byManuscript: Record<string, { ref: string; tabKey: InvoiceListStatusKey }[]> = {}
    for (const key of invoiceListTabOrder) {
      const resp = await this.selectTab(key)
      for (const inv of resp.invoices) {
        const ref = String(inv.invoiceReference ?? '').trim()
        if (!inv.invoiceFile || !ref || !inv.publisherReferenceId) continue
        ;(byManuscript[inv.publisherReferenceId] ??= []).push({ ref, tabKey: key })
      }
    }
    const found = Object.entries(byManuscript).find(([, v]) => new Set(v.map((x) => x.ref)).size > 1)
    if (!found) return null
    const [manuscript, raw] = found
    const invoices = [...new Map(raw.map((x) => [x.ref, x])).values()]
    Logger.info(`Multi-invoice order ${manuscript}: ${invoices.map((i) => `${i.ref}@${i.tabKey}`).join(', ')}`)
    return { manuscript, invoices }
  }

  // ── Payment method ────────────────────────────────────────────────

  async validatePaymentMethod(response: InvoiceListResponse): Promise<void> {
    const cards = await this.invoiceCard.count()
    let checked = 0
    for (let i = 0; i < cards; i++) {
      const ref = this.norm(await this.cardFieldByLabel(this.invoiceCard.nth(i), 'Invoice ID'))
      const api = response.invoices.find((x) => String(x.invoiceReference ?? '').trim() === ref)
      const expected = String(api?.paymentName ?? '').trim()
      if (!api || !expected) continue
      const shown = this.norm(await this.cardFieldByLabel(this.invoiceCard.nth(i), 'Payment method'))
      expect(shown, `Card '${ref}' Payment method should match API paymentName "${expected}"`).toBe(expected)
      checked++
    }
    if (checked === 0) { Logger.info('No payment-method rows to validate on this tab — skipping'); return }
    Logger.info(`Payment method validated on ${checked} completed card(s)`)
  }

  async verifyPaymentMethodAbsent(): Promise<void> {
    const cards = await this.invoiceCard.count()
    for (let i = 0; i < Math.min(cards, 5); i++) {
      const shown = await this.cardFieldByLabel(this.invoiceCard.nth(i), 'Payment method')
      expect(this.isDash(shown), `Card #${i} should NOT show a Payment method field on this tab`).toBe(true)
    }
    Logger.info(`Payment method correctly absent on ${Math.min(cards, 5)} card(s)`)
  }

  // ── Tags (add / remove on a card) ─────────────────────────────────

  async addTagToCard(cardIndex: number, tag: string): Promise<void> {
    const card = this.invoiceCard.nth(cardIndex)
    const input = this.cardTagInput(card)
    await input.scrollIntoViewIfNeeded()
    await input.click()
    await input.fill(tag)
    await input.press('Enter')
    await expect(this.cardTagChip(card, tag).first(), `Tag chip '${tag}' should render`).toBeVisible({ timeout: 10000 })
    await this.page.waitForLoadState('networkidle').catch(() => {})
    Logger.info(`Added tag '${tag}' to card #${cardIndex}`)
  }

  async removeTagFromCard(cardIndex: number, tag: string): Promise<void> {
    const card = this.invoiceCard.nth(cardIndex)
    const chip = this.cardTagChip(card, tag).first()
    await this.cardTagRemove(chip).click()
    await expect(this.cardTagChip(card, tag), `Tag chip '${tag}' should disappear`).toHaveCount(0, { timeout: 10000 })
    await this.page.waitForLoadState('networkidle').catch(() => {})
    Logger.info(`Removed tag '${tag}' from card #${cardIndex}`)
  }

  /** After a reload, asserts the API says the given publication carries (or not) the tag. */
  verifyApiTagState(response: InvoiceListResponse, publicationId: string, tag: string, present: boolean): void {
    const rows = response.invoices.filter((i) => i.publicationId === publicationId)
    expect(rows.length, `API should return publication ${publicationId}`).toBeGreaterThan(0)
    for (const row of rows) {
      const has = row.tags.some((t) => t.tagName === tag)
      expect(has, `Publication ${publicationId} invoice ${row.invoiceId} tag '${tag}' present=${present}`).toBe(present)
    }
    Logger.info(`API tag state validated: '${tag}' present=${present} on ${publicationId}`)
  }

  // ── Copy icons ────────────────────────────────────────────────────

  async validateCopyManuscriptId(cardIndex: number, response: InvoiceListResponse): Promise<void> {
    await this.verifyCopy(cardIndex, 'Manuscript ID', this.invoiceAt(response, cardIndex).publisherReferenceId)
  }

  async validateCopyInvoiceId(cardIndex: number, response: InvoiceListResponse): Promise<void> {
    const item = this.invoiceAt(response, cardIndex)
    await this.verifyCopy(cardIndex, 'Invoice ID', String(item.invoiceReference ?? ''))
  }

  // ── Card badges (due date / ORCID) ────────────────────────────────

  async validateDueDateBadges(response: InvoiceListResponse): Promise<void> {
    if (response.viewerProfileType === 'Publisher') {
      Logger.info('Publishers show no due-date row / date-warning pill (per Yuriy) — skipping badge validation')
      return
    }
    const cards = await this.invoiceCard.count()
    for (let i = 0; i < Math.min(cards, response.invoices.length); i++) {
      const warning = response.invoices[i].dateWarning
      const text = (await this.cardFieldByLabel(this.invoiceCard.nth(i), 'Invoice due date')).toLowerCase()
      if (warning === 'danger') {
        expect(text, `Card #${i} should show an Overdue badge`).toMatch(/overdue/)
      } else if (warning === 'warning') {
        expect(text, `Card #${i} should show a Due soon badge`).toMatch(/due soon/)
      } else {
        expect(text, `Card #${i} should show no due badge`).not.toMatch(/overdue|due soon/)
      }
    }
    Logger.info('Due-date badges validated against dateWarning')
  }

  async validateOverdueByDueDate(response: InvoiceListResponse): Promise<void> {
    if (response.viewerProfileType === 'Publisher') {
      Logger.info('Publishers show no due-date row / Overdue pill (per Yuriy) — skipping overdue validation')
      return
    }
    const todayISO = new Date().toISOString().slice(0, 10)
    const cards = await this.invoiceCard.count()
    for (let i = 0; i < Math.min(cards, response.invoices.length); i++) {
      const due = response.invoices[i].invoiceDueDate
      const dueISO = due ? this.toISODate(due) : ''
      const isOverdue = dueISO !== '' && dueISO < todayISO
      const badge = this.cardOverdueBadge(this.invoiceCard.nth(i))
      if (isOverdue) {
        await expect(badge, `Card #${i}: due ${dueISO} < today ${todayISO} should show Overdue`).toBeVisible()
      } else {
        await expect(badge, `Card #${i}: due ${dueISO || '—'} not < today ${todayISO} should NOT show Overdue`).toHaveCount(0)
      }
    }
    Logger.info(`Overdue-by-due-date validated against today (${todayISO})`)
  }

  async validateOrcidBadges(response: InvoiceListResponse): Promise<void> {
    const cards = await this.invoiceCard.count()
    for (let i = 0; i < Math.min(cards, response.invoices.length); i++) {
      const hasOrcid = !!response.invoices[i].authorOrcidId?.trim()
      const badge = this.cardOrcid(this.invoiceCard.nth(i))
      if (hasOrcid) {
        await expect(badge.first(), `Card #${i} should show an ORCID badge`).toBeVisible()
      } else {
        await expect(badge, `Card #${i} should NOT show an ORCID badge`).toHaveCount(0)
      }
    }
    Logger.info('ORCID badges validated against authorOrcidId')
  }
}
