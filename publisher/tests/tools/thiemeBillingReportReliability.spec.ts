/**
 * thiemeBillingReportReliability.spec.ts  (tools — NOT in the CI matrix)  — COL-640
 *
 * Thieme reported issues downloading & opening the Billing Report from thieme.chronoshub.io
 * (production). This reproduces / rules out those issues along the three axes the ticket asks for:
 *
 *   1. Different browsers  — download through Chrome, Edge, Firefox and Safari/WebKit's OWN
 *      download mechanism (not a Node fetch), N samples each, expect 0 corrupt.
 *   2. Multiple users      — 3 accounts logged in simultaneously, all fire the export at once,
 *      every result must be a valid file (server-side contention check).
 *   3. Opens in Excel      — every downloaded file must pass checkReportBuffer(): OOXML magic +
 *      xlsx parse + "billing" sheet + rows > 0 = "Excel opens it without the corrupt-file popup".
 *
 * Prod-only (the report + the complaint live on Thieme prod). Real browser download paths, so
 * Chrome/Edge must be installed (channels) and Firefox/WebKit provisioned (`npx playwright install`);
 * any missing engine is skipped, not failed. The multi-user test needs PROD_USER{1,2,3}_* in .env.
 *
 * Run (from publisher/):
 *   # full cross-browser sweep (5 downloads per browser)
 *   ENVIRONMENT=prod npx playwright test tests/tools/thiemeBillingReportReliability.spec.ts --project=chromium --reporter=line
 *   # tune sample count
 *   ENVIRONMENT=prod BILLING_SAMPLES=10 npx playwright test tests/tools/thiemeBillingReportReliability.spec.ts --project=chromium --reporter=line
 */

import { test, expect, chromium, firefox, webkit, BrowserType, Browser } from '@playwright/test'
import * as fs from 'fs'
import * as path from 'path'
import { envConfig } from '../../src/config/environment.config'
import { LoginPage } from '../../src/pages/LoginPage'
import {
  EXPORT_PATHS,
  monitorReportInBrowser,
  downloadReportInBrowser,
  checkReportBuffer,
  BrowserMonitorResult,
} from '../../src/utils/billingReportDownload'
import { outputDir } from '../../src/utils/paths'

const isProd = envConfig.getEnvironment() === 'prod'
const stamp = new Date().toISOString().slice(0, 10)
const samples = parseInt(process.env.BILLING_SAMPLES || '5', 10) || 5

/** Chrome/Edge use real installed apps (channels); Firefox/WebKit use bundled engines. */
const BROWSERS: { label: string; type: BrowserType; channel?: string }[] = [
  { label: 'chrome', type: chromium, channel: 'chrome' },
  { label: 'edge', type: chromium, channel: 'msedge' },
  { label: 'firefox', type: firefox },
  { label: 'webkit', type: webkit },
]

/** UI login on a fresh page; leaves the page on an authenticated app view. */
async function loginAs(page: import('@playwright/test').Page, username: string, password: string): Promise<void> {
  // Manually-launched browsers don't inherit playwright.config `use` timeouts — prod is slow, so raise them.
  page.setDefaultNavigationTimeout(120000)
  page.setDefaultTimeout(60000)
  const loginPage = new LoginPage(page)
  await loginPage.navigate()
  try {
    const accept = page.getByRole('button', { name: /accept all/i })
    if (await accept.isVisible({ timeout: 4000 })) await accept.click()
  } catch {}
  await loginPage.login(username, password)
  // Login is done once the password field has detached (app view has taken over).
  await page.locator('#loginPassword').waitFor({ state: 'detached', timeout: 60000 }).catch(() => {})
}

test.describe('Billing report reliability on Thieme prod (COL-640)', () => {
  test.skip(!isProd, 'COL-640 runs against Thieme production only (ENVIRONMENT=prod)')

  test('generates reliably & opens in Excel across browsers', async () => {
    test.setTimeout(60 * 60 * 1000) // 4 browsers × N slow prod downloads

    const cfg = envConfig.getConfig()
    const url = new URL(cfg.baseUrl).origin + EXPORT_PATHS.billing
    const evidenceDir = outputDir('col640-billing', stamp)

    const results: BrowserMonitorResult[] = []
    const skipped: { label: string; reason: string }[] = []

    for (const b of BROWSERS) {
      let browser: Browser
      try {
        browser = await b.type.launch({ channel: b.channel, headless: true })
      } catch (e: any) {
        const hint = b.channel ? `${b.channel} not installed` : `run: npx playwright install ${b.label}`
        skipped.push({ label: b.label, reason: `${hint} (${String(e?.message || e).slice(0, 60)})` })
        continue
      }
      try {
        // permissions:[] — override the config's clipboard perms, which Firefox rejects.
        const context = await browser.newContext({ acceptDownloads: true, permissions: [] })
        const page = await context.newPage()
        await loginAs(page, cfg.username, cfg.password)
        results.push(await monitorReportInBrowser(page, url, { label: b.label, samples, evidenceDir }))
        await context.close()
      } finally {
        await browser.close()
      }
    }

    console.log('\n' + '─'.repeat(72))
    console.log(`COL-640 cross-browser — ${samples} download(s) per browser`)
    for (const r of results) {
      const rate = ((r.corruptCount / r.samples) * 100).toFixed(0)
      console.log(`  ${r.label.padEnd(8)}: ${r.corruptCount === 0 ? 'OK' : 'CORRUPT'}  corrupt ${r.corruptCount}/${r.samples} (${rate}%)  rows ${r.rows ?? '-'}`)
      for (const f of r.failures) console.log(`      #${f.index}: ${f.reason}${f.evidencePath ? ` → ${f.evidencePath}` : ''}`)
    }
    for (const s of skipped) console.log(`  ${s.label.padEnd(8)}: SKIPPED — ${s.reason}`)
    console.log('─'.repeat(72))

    expect(results.length, `no browsers ran (all skipped: ${skipped.map(s => s.label).join(', ')})`).toBeGreaterThan(0)
    for (const r of results) {
      expect(r.rows ?? 0, `[${r.label}] never obtained a valid report`).toBeGreaterThan(0)
      expect(r.corruptCount, `[${r.label}] ${r.corruptCount}/${r.samples} downloads corrupt (evidence in ${evidenceDir})`).toBe(0)
    }
  })

  test('generates reliably with multiple users logged in simultaneously', async () => {
    test.setTimeout(30 * 60 * 1000)

    const cfg = envConfig.getConfig()
    const url = new URL(cfg.baseUrl).origin + EXPORT_PATHS.billing
    const evidenceDir = outputDir('col640-billing-concurrent', stamp)

    const users = [1, 2, 3]
      .map((n) => ({
        label: `user${n}`,
        username: process.env[`PROD_USER${n}_USERNAME`] || '',
        password: process.env[`PROD_USER${n}_PASSWORD`] || '',
      }))
      .filter((u) => u.username && u.password)

    test.skip(users.length < 2, 'Set PROD_USER{1,2,3}_USERNAME/PASSWORD in publisher/.env to run the multi-user test')

    const browser = await chromium
      .launch({ channel: 'chrome', headless: true })
      .catch(() => chromium.launch({ headless: true }))

    try {
      // one isolated (cookie-separate) session per user, logged in concurrently
      const sessions = await Promise.all(
        users.map(async (u) => {
          const context = await browser.newContext({ acceptDownloads: true, permissions: [] })
          const page = await context.newPage()
          await loginAs(page, u.username, u.password)
          return { u, context, page }
        }),
      )

      // fire the export at the same instant — the real contention test
      const outcomes = await Promise.all(
        sessions.map(async (s) => {
          try {
            const buf = await downloadReportInBrowser(s.page, url)
            const integ = checkReportBuffer(buf)
            if (!integ.ok) {
              fs.mkdirSync(evidenceDir, { recursive: true })
              fs.writeFileSync(path.join(evidenceDir, `${s.u.label}-corrupt.bin`), buf)
            }
            return { label: s.u.label, ok: integ.ok, reason: integ.reason, rows: integ.rows, bytes: integ.bytes }
          } catch (e: any) {
            return { label: s.u.label, ok: false, reason: String(e?.message || e).slice(0, 80), rows: undefined, bytes: 0 }
          }
        }),
      )

      for (const s of sessions) await s.context.close()

      console.log('\n' + '─'.repeat(72))
      console.log(`COL-640 concurrent users — ${users.length} simultaneous downloads`)
      for (const o of outcomes) console.log(`  ${o.label.padEnd(8)}: ${o.ok ? 'OK' : 'FAILED'}  ${o.reason}  rows ${o.rows ?? '-'}`)
      console.log('─'.repeat(72))

      for (const o of outcomes) {
        expect(o.ok, `[${o.label}] concurrent download invalid: ${o.reason} (evidence in ${evidenceDir})`).toBe(true)
      }
    } finally {
      await browser.close()
    }
  })
})
