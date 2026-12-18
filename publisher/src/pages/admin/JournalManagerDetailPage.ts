import { Page, Locator } from '@playwright/test'
import { BasePage } from '../BasePage'
import { envConfig } from '../../config/environment.config'

/**
 * Journal Manager DETAIL page (a single journal's licenses + prices), used only by
 * the mismatch-evidence tool. Deliberately separate from JournalManagerPage (which
 * the CI suite depends on) so this read-only-but-enters-edit-mode flow can't affect
 * those tests. Selectors mapped from recon on thieme prod.
 *
 * IMPORTANT: this enters edit mode on production. It must only ever open + Cancel —
 * never Save. `cancelAll()` closes any open form/modal without persisting.
 */
export class JournalManagerDetailPage extends BasePage {
  private readonly appBaseUrl: string
  private readonly licenseOption: Locator      // top-level license rows (Publishing Options)
  private readonly licenseName: Locator        // ".option__header__details__name"
  private readonly chargeOption: Locator       // charge tranches inside the license form
  private readonly cookiebotAccept: Locator

  constructor(page: Page) {
    const config = envConfig.getConfig()
    super(page, `${config.baseUrl}app/journals`)
    this.appBaseUrl = config.baseUrl
    this.licenseOption = page.locator('.option')
    this.licenseName = page.locator('.option__header__details__name')
    this.chargeOption = page.locator('.form-field--prices .option')
    this.cookiebotAccept = page.locator('#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll')
  }

  async dismissCookiebot(): Promise<void> {
    if (await this.cookiebotAccept.count()) {
      await this.cookiebotAccept.first().click().catch(() => {})
      await this.page.waitForTimeout(400)
    }
  }

  /** Deep-link straight to a journal's detail tab by productId (the detail key). */
  async openJournal(productId: string): Promise<void> {
    const url = `${this.appBaseUrl}app/journals?tab=${encodeURIComponent(productId)}&active=${encodeURIComponent(productId)}`
    await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 })
    await this.dismissCookiebot()
    await this.licenseOption.first().waitFor({ state: 'visible', timeout: 30000 })
  }

  /** Display names of every license row, e.g. "Published CC-BY 4.0 No embargo". */
  async licenseNames(): Promise<string[]> {
    return this.licenseName.evaluateAll((els: any[]) =>
      els.map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim())
    )
  }

  /** Opens the edit form for the license whose name matches; false if not found. */
  async openLicenseByName(name: string): Promise<boolean> {
    const names = await this.licenseNames()
    const idx = names.findIndex((n) => n === name)
    if (idx < 0) return false
    await this.licenseOption.nth(idx).locator('.option__header__actions button').first().click()
    await this.page.locator('.form-field--prices').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {})
    return true
  }

  /** Charge-tranche labels in the open license form, e.g. "APC (31/12/2025 - 31/12/2026)". */
  async chargeLabels(): Promise<string[]> {
    return this.chargeOption.evaluateAll((els: any[]) =>
      els.map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim())
    )
  }

  private rangeContains(label: string, d: Date): boolean {
    const m = label.match(/(\d{2}\/\d{2}\/\d{4})\s*-\s*(\d{2}\/\d{2}\/\d{4})/)
    if (!m) return false
    const parse = (s: string) => {
      const [dd, mm, yy] = s.split('/').map(Number)
      return new Date(yy, mm - 1, dd)
    }
    return parse(m[1]) <= d && d <= parse(m[2])
  }

  /** Opens the Price modal for the tranche active on `runDate` (else the last one). */
  async openActiveChargeModal(runDate: Date): Promise<boolean> {
    const labels = await this.chargeLabels()
    if (!labels.length) return false
    let ci = labels.findIndex((l) => this.rangeContains(l, runDate))
    if (ci < 0) ci = labels.length - 1
    await this.chargeOption.nth(ci).locator('.option__header__actions button').first().click()
    await this.page.waitForTimeout(800)
    return true
  }

  /**
   * Captures the evidence UNCROPPED: a full-page screenshot (so the journal title
   * heading — however long — the journal tab, and the open Price modal are all in
   * frame) with a banner injected at the top showing the real page URL. The URL
   * bar itself is browser chrome that page.screenshot() can't capture, so we render
   * the actual page.url() into the page as verifiable proof of which journal this is.
   */
  async captureEvidence(screenshotPath: string): Promise<void> {
    const url = this.page.url()
    await this.page.evaluate((u: string) => {
      const id = '__evidence_banner__'
      // @ts-ignore - document exists in browser context
      let b = document.getElementById(id)
      if (!b) {
        // @ts-ignore
        b = document.createElement('div')
        b.id = id
        // @ts-ignore
        document.body.appendChild(b)
      }
      b.textContent = `Evidence URL:  ${u}`
      b.style.cssText =
        'position:fixed;top:0;left:0;right:0;z-index:2147483647;background:#05132e;color:#fff;' +
        'font:600 14px/1.5 monospace;padding:10px 16px;text-align:center;letter-spacing:.3px;'
    }, url)
    try {
      await this.page.screenshot({ path: screenshotPath, fullPage: true })
    } finally {
      // @ts-ignore - document exists in browser context
      await this.page.evaluate(() => document.getElementById('__evidence_banner__')?.remove()).catch(() => {})
    }
  }

  /** Closes any open modal/form via Cancel — NEVER Save. Safe to call unconditionally. */
  async cancelAll(): Promise<void> {
    const cancels = this.page.getByRole('button', { name: /^Cancel$/i })
    const n = await cancels.count()
    // Close inner (modal) first, then outer (form): click from last to first.
    for (let i = n - 1; i >= 0; i--) {
      await cancels.nth(i).click().catch(() => {})
      await this.page.waitForTimeout(300)
    }
  }
}
