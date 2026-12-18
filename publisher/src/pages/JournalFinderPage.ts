import { Page, Locator } from '@playwright/test'
import { BasePage } from './BasePage'
import { envConfig } from '../config/environment.config'

/** One publishing option (license row) within a journal card. */
export interface JournalFinderOption {
  index: number
  value: string            // <option value> — the license key, e.g. "CC-BY 4.0"
  label: string            // full option text, e.g. "Published Version - CC-BY 4.0 - No Embargo"
  dataPrice: string        // <option data-price> — per-option raw price, e.g. "1,695.75"
  pkid: string             // <option data-pkid> — join key to the price block
  optionId: string
  compliant: string
  /** Visible "List Price" currency lines, e.g. { EUR: "1,790.00", USD: "1,995.00" }. */
  listPrice: Record<string, string>
  /** All pricing sections (there can be more than "List Price"). */
  pricingSections: { header: string; lines: Record<string, string> }[]
  /** Filled in during screenshot capture. */
  screenshot?: string
}

/** One journal card. */
export interface JournalFinderJournal {
  index: number
  title: string
  issn: string
  eISSN: string
  oaType: string
  options: JournalFinderOption[]
}

/**
 * JournalFinder is the LEGACY (non-Vue) journal guide at
 * journalfinder.chronoshub.io/?profile=<profile>. It has no API, so this page
 * object scrapes the server-rendered markup.
 *
 * Access model: the site shares the ChronosHub `.chronoshub.io` session cookie,
 * so logging into <profile>.chronoshub.io first authorizes it in the same
 * browser context (confirmed on thieme prod).
 *
 * All journals render on a single page — no search/pagination needed.
 */
export class JournalFinderPage extends BasePage {
  readonly journalCard: Locator
  private readonly licenseSelect: Locator

  constructor(page: Page) {
    const profile = envConfig.getConfig().api.profileId
    super(page, `https://journalfinder.chronoshub.io/?profile=${profile}`)

    this.journalCard = page.locator('div.journal.bg-white')
    this.licenseSelect = page.locator('select.jsLicense')
  }

  /** Waits until the journal cards are rendered. */
  async waitForJournals(timeout = 60000): Promise<void> {
    await this.journalCard.first().waitFor({ state: 'visible', timeout })
    await this.page.waitForLoadState('networkidle').catch(() => {})
    await this.page.waitForTimeout(1500)
  }

  async journalCount(): Promise<number> {
    return this.journalCard.count()
  }

  /**
   * Extracts every journal + option + price in a single DOM pass. This is the
   * authoritative data source (independent of the click-to-screenshot loop).
   */
  async scrapeAllJournals(): Promise<JournalFinderJournal[]> {
    const raw = await this.page.evaluate(() => {
      const clean = (s: string | null | undefined) => (s || '').replace(/\s+/g, ' ').trim()

      // @ts-ignore - document exists in browser context
      const cards = Array.from(document.querySelectorAll('div.journal.bg-white'))
      return cards.map((card: any, index: number) => {
        const title = clean(card.querySelector('.journal__title')?.textContent)
        const identifiers = clean(card.querySelector('.journal__identifiers')?.textContent)

        const oaIcon = card.querySelector('[class*="journal__icon--"]')
        let oaType = ''
        if (oaIcon) {
          // Tooltip reads e.g. "Gold Open Access: All articles are ..." — keep the label before ":".
          const tooltip = (oaIcon.getAttribute('data-original-title') || '').split(':')[0].trim()
          const cls = oaIcon.className.match(/journal__icon--([a-z-]+)/)?.[1] ?? ''
          oaType = tooltip || cls
        }

        // Map pkid -> pricing sections from the (possibly hidden) price blocks.
        const priceByPkid: Record<string, { header: string; lines: Record<string, string> }[]> = {}
        card.querySelectorAll('.license__content-js').forEach((blk: any) => {
          const pkid = blk.getAttribute('data-fee-pkid') || ''
          const sections = Array.from(blk.querySelectorAll('.pricing')).map((sec: any) => {
            const header = clean(sec.querySelector('.pricing__header')?.textContent)
            const lines: Record<string, string> = {}
            sec.querySelectorAll('.pricing__content-line').forEach((ln: any) => {
              const label = clean(ln.querySelector('.pricing__content-label')?.textContent)
              const value = clean(ln.querySelector('.pricing__content-value')?.textContent)
              if (label) lines[label] = value
            })
            return { header, lines }
          })
          if (pkid) priceByPkid[pkid] = sections
        })

        const options = Array.from(card.querySelectorAll('select.jsLicense option')).map(
          (op: any, optIndex: number) => {
            const pkid = op.getAttribute('data-pkid') || ''
            const sections = priceByPkid[pkid] || []
            const listSection = sections.find((s) => /list price/i.test(s.header)) || sections[0]
            return {
              index: optIndex,
              value: op.getAttribute('value') || '',
              label: clean(op.textContent),
              dataPrice: op.getAttribute('data-price') || '',
              pkid,
              optionId: op.getAttribute('data-optionid') || '',
              compliant: op.getAttribute('data-compliant') || '',
              listPrice: listSection?.lines || {},
              pricingSections: sections,
            }
          }
        )

        return { index, title, identifiers, oaType, options }
      })
    })

    // Parse ISSN / eISSN out of the identifiers blob in Node (regex is simpler here).
    return raw.map((j: any) => {
      const eISSN = j.identifiers.match(/eISSN:\s*([0-9Xx-]+)/)?.[1] ?? ''
      const issn = j.identifiers.match(/(?<!e)ISSN:\s*([0-9Xx-]+)/)?.[1] ?? ''
      const { identifiers, ...rest } = j
      return { ...rest, issn, eISSN } as JournalFinderJournal
    })
  }

  /**
   * Selects a specific option in a journal's dropdown (which unhides its List
   * Price block) and screenshots the whole journal card as evidence.
   * Returns true on success, false if the interaction failed (logged by caller).
   */
  async selectOptionAndScreenshot(
    journalIndex: number,
    option: JournalFinderOption,
    screenshotPath: string
  ): Promise<boolean> {
    const card = this.journalCard.nth(journalIndex)
    const select = card.locator('select.jsLicense')
    try {
      await select.selectOption({ index: option.index }, { timeout: 10000 })

      // Wait for the matching price block to become visible (unhidden).
      if (option.pkid) {
        await card
          .locator(`.license__content-js[data-fee-pkid="${option.pkid}"]`)
          .waitFor({ state: 'visible', timeout: 5000 })
          .catch(() => {})
      }
      await this.page.waitForTimeout(150)
      await card.scrollIntoViewIfNeeded()
      await card.screenshot({ path: screenshotPath })
      return true
    } catch {
      return false
    }
  }
}
