import { Page, Locator } from '@playwright/test';
import { BasePage } from '../BasePage';
import { envConfig } from '../../config/environment.config';
import { Logger } from '@utils/logger';

export interface OldArticleDetailFields {
  title: string
  publishedDateHeader: string 
  journal: string
  organisation: string
  doi: string
  licence: string
  openAccessStatus: string
  dateSubmitted: string
  dateAccepted: string
  datePublished: string
}

export class OldPublicationPage extends BasePage {

  // List view
  private readonly articleTitle: Locator
  private readonly totalCount: Locator
  private readonly pageSize: Locator
  private readonly pageSizeOptions: (value: string) => Locator
  private readonly totalArticleCount: Locator
  private readonly nextPage: Locator

  // Detail view
  private readonly publishedDate: Locator
  private readonly articleCardInfo: Locator

  constructor(page: Page) {
    const config = envConfig.getConfig()
    super(page, `${config.baseUrl}publication/`)

    this.articleTitle = page.locator(`h4[class='article-title']`)
    this.totalCount = page.locator(`div[class='resultsSquare']`)
    this.publishedDate = page.locator(`div[class='articleInfo-status articleInfo-published']`)
    this.articleCardInfo = page.locator(`div[class='articleInfo-grid']`)
    this.pageSize = page.locator(`select[name='pagingsize']`)
    this.pageSizeOptions = (value: string) => this.pageSize.locator(`option[value='${value}']`)
    this.totalArticleCount = page.locator(`div[class='resultsSquare']`)
    this.nextPage = page.locator(`li[class='next'] a`)
  }

  async validatePage(): Promise<void> {
    await this.verifyUrl(/\/publications\/?(\?.*)?$/)
  }

  async navigateAllArticles(): Promise<void> {
    const config = envConfig.getConfig()

    await this.page.goto(
      `${config.baseUrl}publications/?curpage=1&pagesize=10000`,
      { waitUntil: 'domcontentloaded', timeout: 120000 }
    )
    await this.articleTitle.first().waitFor({ state: 'visible', timeout: 120000 })

    const total = await this.getTotalArticleCount()
    Logger.info(`Waiting for all ${total} articles to render...`)
    await this.page.waitForFunction(
      // @ts-ignore
      ({ selector, expected }) => document.querySelectorAll(selector).length >= expected,
      { selector: "h4[class='article-title']", expected: total },
      { timeout: 300000 }
    )
    Logger.info(`All ${total} articles loaded on old publications page`)
  }

  // ── Private helpers ─────────────────────────────────────────────────────────

  private getInfoItemValue(label: string): Locator {
    return this.page
      .locator("span[class='articleInfoItem']")
      .filter({ has: this.page.locator("div[class='articleInfoItem-label']", { hasText: label }) })
      .locator("div[class='articleInfoItem-value'], a[class='articleInfoItem-value']")
  }

  private async safeInfoText(label: string): Promise<string> {
    const loc = this.getInfoItemValue(label)
    if (await loc.count() === 0) return ''
    return (await loc.first().textContent())?.trim() ?? ''
  }

  private async getPublishedDateHeader(): Promise<string> {
    if (await this.publishedDate.count() === 0) return ''
    const raw = (await this.publishedDate.first().textContent())?.trim() ?? ''
    const match = raw.match(/(\d{2}\/\d{2}\/\d{4})/)
    return match ? match[1] : ''
  }

  private async getRawArticlesFromPage(): Promise<{ title: string; href: string; status: string }[]> {
    await this.articleTitle.first().waitFor({ state: 'visible' })
    return this.page.locator("h4[class='article-title']").evaluateAll(els => {
      return els.map(el => {
        const a = el.querySelector('a')
        const href = a?.getAttribute('href') ?? ''
        const title = (a?.getAttribute('title') ?? a?.textContent ?? '').trim()
        // @ts-ignore
        let node: Element | null = el
        // @ts-ignore
        let statusEl: Element | null = null
        while (node && !statusEl) {
          statusEl =
            node.querySelector("span[class='statusSmall articleInfoItem']") ??
            node.querySelector("span[class*='statusSmall']") ??
            null
          node = node.parentElement
        }
        let status = (statusEl?.textContent ?? '').replace(/^Status\s*/i, '').trim()
        if (!status) {
          // @ts-ignore
          let n: Element | null = el
          while (n) {
            const pub = n.querySelector("div[class*='articleInfo-published']")
            if (pub) { status = 'Published'; break }
            n = n.parentElement
          }
        }
        return { href, title, status }
      })
    })
  }

  // ── Public methods ───────────────────────────────────────────────────────────

  async collectAllArticlesPaginated(pageSize = 2500): Promise<{
    articles: { title: string; status: string }[]
    duplicates: { title: string; uids: string[] }[]
  }> {
    const config = envConfig.getConfig()

    await this.page.goto(
      `${config.baseUrl}publications/?curpage=1&pagesize=${pageSize}`,
      { waitUntil: 'domcontentloaded', timeout: 120000 }
    )
    await this.articleTitle.first().waitFor({ state: 'visible', timeout: 120000 })

    const total = await this.getTotalArticleCount()
    Logger.info(`Total: ${total} articles — paginating in chunks of ${pageSize}`)

    const allRaw: { title: string; href: string; status: string }[] = []
    let pageNum = 1

    while (true) {
      const raw = await this.getRawArticlesFromPage()
      allRaw.push(...raw)
      Logger.info(`Page ${pageNum}: +${raw.length} | ${allRaw.length}/${total} collected`)

      if (allRaw.length >= total) break  // collected everything — skip next-page check
      if (!await this.hasNextPage()) break

      pageNum++
      await this.page.goto(
        `${config.baseUrl}publications/?curpage=${pageNum}&pagesize=${pageSize}`,
        { waitUntil: 'domcontentloaded', timeout: 120000 }
      )

      // Detect session expiry redirect (e.g. → dashboard/ instead of publications/)
      if (!this.page.url().includes('/publications/')) {
        Logger.warn(`Page ${pageNum}: redirected to "${this.page.url()}" — session may have expired. Attempting recovery...`)
        // Navigate to root to re-establish the ASP.NET session, then retry
        await this.page.goto(config.baseUrl, { waitUntil: 'domcontentloaded', timeout: 30000 })
        await this.page.goto(
          `${config.baseUrl}publications/?curpage=${pageNum}&pagesize=${pageSize}`,
          { waitUntil: 'domcontentloaded', timeout: 120000 }
        )
        if (!this.page.url().includes('/publications/')) {
          Logger.warn(`Recovery failed on page ${pageNum} — stopping with ${allRaw.length} articles collected so far`)
          break
        }
        Logger.info(`Session recovered — resuming from page ${pageNum}`)
      }

      await this.articleTitle.first().waitFor({ state: 'visible', timeout: 120000 })
    }

    // Compute duplicates across all pages (same title, different href)
    const byTitle = new Map<string, Set<string>>()
    for (const { title, href } of allRaw) {
      const key = title.toLowerCase()
      if (!key || !href) continue
      if (!byTitle.has(key)) byTitle.set(key, new Set())
      byTitle.get(key)!.add(href)
    }
    const duplicates = [...byTitle.entries()]
      .filter(([, hrefs]) => hrefs.size > 1)
      .map(([title, hrefs]) => ({
        title,
        uids: [...hrefs].map(h => {
          const m = h.match(/\/publication\/([^/]+)\//)
          return m ? m[1] : h
        }),
      }))

    // Deduplicate by href for the final article list
    const seen = new Set<string>()
    const articles = allRaw
      .filter(({ href }) => {
        if (!href || seen.has(href)) return false
        seen.add(href)
        return true
      })
      .map(({ title, status }) => ({ title, status }))

    Logger.info(`Collected ${articles.length} unique articles across ${pageNum} page(s) — ${duplicates.length} duplicate title(s)`)
    return { articles, duplicates }
  }

  async getDuplicateArticles(): Promise<{ title: string; uids: string[] }[]> {
    return this.page.locator("h4[class='article-title'] a").evaluateAll(els => {
      const byTitle = new Map<string, Set<string>>()
      for (const a of els) {
        const title = (a.getAttribute('title') ?? a.textContent ?? '').trim().toLowerCase()
        const href  = a.getAttribute('href') ?? ''
        if (!title || !href) continue
        if (!byTitle.has(title)) byTitle.set(title, new Set())
        byTitle.get(title)!.add(href)
      }
      return [...byTitle.entries()]
        .filter(([, hrefs]) => hrefs.size > 1)
        .map(([title, hrefs]) => ({
          title,
          uids: [...hrefs].map(h => {
            const m = h.match(/\/publication\/([^/]+)\//)
            return m ? m[1] : h
          }),
        }))
    })
  }

  async setPageSize(value: string): Promise<void> {
    await this.pageSize.waitFor({ state: 'visible' })
    await this.pageSize.selectOption(value)
    await this.articleTitle.first().waitFor({ state: 'visible' })
    Logger.info(`Page size set to ${value}`)
  }

  async hasNextPage(): Promise<boolean> {
    const disabled = this.page.locator("li.next.disabled, li[class='next disabled']")
    if (await disabled.count() > 0) return false
    return (await this.nextPage.count()) > 0
  }

  async goToNextPage(): Promise<void> {
    await this.nextPage.click()
    await this.articleTitle.first().waitFor({ state: 'visible' })
    Logger.info('Navigated to next page')
  }

  async goBackToList(): Promise<void> {
    await this.page.goBack()
    await this.articleTitle.first().waitFor({ state: 'visible' })
  }

  async getArticleCount(): Promise<number> {
    return this.articleTitle.count()
  }

  async getAllArticleTitles(): Promise<string[]> {
    await this.articleTitle.first().waitFor({ state: 'visible' })
    return this.page.locator("h4[class='article-title'] a").evaluateAll(els => {
      const seen = new Set<string>()
      return els
        .filter(a => {
          const href = a.getAttribute('href') ?? ''
          if (!href || seen.has(href)) return false
          seen.add(href)
          return true
        })
        .map(a => (a.getAttribute('title') ?? a.textContent ?? '').trim())
        .filter(t => t.length > 0)
    })
  }

  async getAllArticlesFromList(): Promise<{ title: string; status: string }[]> {
    await this.articleTitle.first().waitFor({ state: 'visible' })
    return this.page.locator("h4[class='article-title']").evaluateAll(els => {
      const seen = new Set<string>()
      return els
        .map(el => {
          const a = el.querySelector('a')
          const href = a?.getAttribute('href') ?? ''
          const title = (a?.getAttribute('title') ?? a?.textContent ?? '').trim()
          // @ts-ignore
          let node: Element | null = el
          // @ts-ignore
          let statusEl: Element | null = null
          while (node && !statusEl) {
            statusEl =
              node.querySelector("span[class='statusSmall articleInfoItem']") ??
              node.querySelector("span[class*='statusSmall']") ??
              null
            node = node.parentElement
          }
          let status = (statusEl?.textContent ?? '').replace(/^Status\s*/i, '').trim()

          if (!status) {
            // @ts-ignore
            let n: Element | null = el
            while (n) {
              const pub = n.querySelector("div[class*='articleInfo-published']")
              if (pub) { status = 'Published'; break }
              n = n.parentElement
            }
          }
          return { href, title, status }
        })
        .filter(item => {
          if (!item.href || seen.has(item.href)) return false
          seen.add(item.href)
          return true
        })
        .map(({ title, status }) => ({ title, status }))
    })
  }

  async getTotalArticleCount(): Promise<number> {
    await this.totalCount.waitFor({ state: 'visible' })
    const text = (await this.totalCount.textContent()) ?? ''
    const match = text.match(/\d+/)
    if (!match) throw new Error(`Could not parse article count from text: "${text}"`)
    return parseInt(match[0], 10)
  }

  async clickArticleAtIndex(index: number = 0): Promise<void> {
    await this.articleTitle.nth(index).waitFor({ state: 'visible' })
    await this.articleTitle.nth(index).click()
    await this.articleCardInfo.waitFor({ state: 'visible' })
    Logger.info(`Clicked article at index ${index} — detail grid loaded`)
  }

  async getDetailFields(): Promise<OldArticleDetailFields> {
    await this.articleCardInfo.waitFor({ state: 'visible' })

    const title = (await this.articleTitle.first().textContent())?.trim() ?? ''
    const publishedDateHeader = await this.getPublishedDateHeader()
    const journal = await this.safeInfoText('Journal')
    const organisation = await this.safeInfoText('Organisation')
    const doi = await this.safeInfoText('DOI')
    const licence = await this.safeInfoText('Licence')
    const openAccessStatus = await this.safeInfoText('Open Access Status')
    const dateSubmitted = await this.safeInfoText('Date submitted')
    const dateAccepted = await this.safeInfoText('Date accepted')
    const datePublished = await this.safeInfoText('Date published')

    Logger.info(
      `Old page — title: "${title}" | doi: "${doi}" | journal: "${journal}" | published: "${publishedDateHeader || 'no'}"`
    )

    return {
      title,
      publishedDateHeader,
      journal,
      organisation,
      doi,
      licence,
      openAccessStatus,
      dateSubmitted,
      dateAccepted,
      datePublished,
    }
  }
}
