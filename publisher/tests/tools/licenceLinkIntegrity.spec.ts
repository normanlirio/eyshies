/**
 * licenceLinkIntegrity.spec.ts  (tools — COL-1607; NOT in the CI matrix)
 *
 * COL-1607 / COL-1410 production check — read-only. On the Article List, every SIGNED article's
 * "Licence Agreement" link should serve the SAVED file (dynamic.aspx?type=license&downloadfile=…)
 * rather than a fresh template render (PDFRequestHandler.ashx), and that PDF should open and carry
 * the corresponding author's name. Reports per-article + an Excel; flags any link still on the old
 * handler (a regression / pre-release exception to triage).
 *
 * Covers Check 2 across three surfaces — Article List, the Publication page, and the legacy
 * License Management page (/licensemanagement/) — plus Check 5 (render articles still open). The
 * old Authors dashboard stays manual; signing (1), template edit (3) and the export/share
 * compare (4) are Matej's. All page structure lives in the page objects (PublicationPage,
 * LicenseManagementPage); this spec only orchestrates get→classify→download→assert.
 *
 * License Management spans the full article history (thousands of rows including pre-COL-1410
 * signatures), so a render link there is legacy history — the same article renders on every
 * surface — not a regression. That surface therefore asserts the stored mechanism is LIVE (stored
 * links exist and each returns a valid PDF) and reports render rows as context, rather than
 * demanding zero renders like the recent-only Article List / Publication surfaces do.
 *
 * Run: ENVIRONMENT=prod npx playwright test tests/tools/licenceLinkIntegrity.spec.ts --project=chromium --reporter=line
 *   COL1607_SAMPLE=40 cards scanned on the Article List (default 30);
 *   COL1607_PUB_SAMPLE / COL1607_LM_SAMPLE tune the Publication / License-Management samples.
 */
import { test, expect } from '../../src/fixtures/base.fixture'
import { envConfig } from '../../src/config/environment.config'
import { LoginPage } from '../../src/pages/LoginPage'
import { PdfHelper } from '../../src/helpers/PdfHelper'
import { outputDir } from '../../src/utils/paths'
import * as fs from 'fs'
import * as path from 'path'
import * as XLSX from 'xlsx'

type LinkKind = 'stored' | 'render' | 'other'

interface Row {
  title: string; author: string; kind: LinkKind
  pdfValid: boolean; authorInPdf: boolean; status: number; href: string; pubId: string; note: string
}

/** Classify a licence link by its handler: the saved file vs a live template render. */
const classify = (href: string): LinkKind =>
  /dynamic\.aspx\?type=license&downloadfile=/i.test(href) ? 'stored'
    : (/PDFRequestHandler\.ashx/i.test(href) ? 'render' : 'other')

/** The article GUID carried by either link shape (downloadfile=<guid>… or key=<guid>). */
const pubIdOf = (href: string): string => (href.match(/(?:downloadfile|key)=([0-9A-Fa-f-]{36})/) || [])[1] || ''

test('COL-1607 — article-list licence links serve the saved file', async ({ page, publicationPage, dashboardPage, licenseManagementPage }) => {
  test.setTimeout(20 * 60 * 1000)
  page.setDefaultNavigationTimeout(120000)
  page.setDefaultTimeout(60000)

  const origin = new URL(envConfig.getConfig().baseUrl).origin
  const sample = parseInt(process.env.COL1607_SAMPLE || '30', 10) || 30

  /** Download a licence link and validate the response is a real (non-empty) PDF. */
  const fetchPdf = async (href: string): Promise<{ status: number; buf: Buffer; pdfValid: boolean }> => {
    const res = await page.request.get(href.startsWith('http') ? href : origin + href, { timeout: 120000 })
    const buf = Buffer.from(await res.body())
    const { isPdf, sizeBytes } = PdfHelper.validateBytes(buf)
    return { status: res.status(), buf, pdfValid: isPdf && sizeBytes > 1024 }
  }

  const lp = new LoginPage(page)
  await lp.navigate()
  await lp.dismissConsentIfPresent()
  await lp.loginWithDefaultCredentials()
  await page.locator('#loginPassword').waitFor({ state: 'detached', timeout: 60000 }).catch(() => {})

  // --- Article List surface: signed cards on the Published tab serve the saved file. ---
  await dashboardPage.navigateToAllArticles()
  await publicationPage.validatePage()
  await publicationPage.selectStatus('Published')
  const signedLinks = await publicationPage.getSignedLicenceLinks(sample)

  const rows: Row[] = []
  for (const link of signedLinks) {
    const row: Row = {
      title: link.title, author: link.author, kind: classify(link.href),
      pdfValid: false, authorInPdf: false, status: 0, href: link.href, pubId: pubIdOf(link.href), note: '',
    }
    try {
      const { status, buf, pdfValid } = await fetchPdf(link.href)
      row.status = status; row.pdfValid = pdfValid
      if (row.pdfValid && link.author) {
        const text = await PdfHelper.extractText(buf).catch(() => '')
        row.authorInPdf = PdfHelper.textContainsToken(text, link.author)
      }
    } catch (e: any) { row.note = String(e?.message || e).slice(0, 80) }
    rows.push(row)
    console.log(`  ${row.kind.padEnd(6)} pdf:${row.pdfValid ? 'ok' : 'BAD'} author:${row.authorInPdf ? 'y' : 'n'} "${row.title.slice(0, 34)}"`)
  }

  const c = (k: LinkKind) => rows.filter(r => r.kind === k).length
  const renderRows = rows.filter(r => r.kind === 'render')
  const badPdf = rows.filter(r => r.kind === 'stored' && !r.pdfValid)
  console.log(`\nCOL-1607 article-list: ${rows.length} signed cards → stored:${c('stored')} render:${c('render')} other:${c('other')} | stored-with-bad-pdf:${badPdf.length}`)
  renderRows.forEach(r => console.log(`  RENDER (still on old handler): "${r.title}"`))

  // --- Publication-page surface: bounded sample of the stored article-list rows. ---
  const pubSample = parseInt(process.env.COL1607_PUB_SAMPLE || '5', 10) || 5
  const pubRows: { title: string; pubId: string; kind: string; pdfValid: boolean; status: number; href: string }[] = []
  for (const t of rows.filter(r => r.kind === 'stored' && r.pubId).slice(0, pubSample)) {
    const href = await publicationPage.getPublicationPageLicenceHref(t.pubId)
    if (href === null) {
      pubRows.push({ title: t.title, pubId: t.pubId, kind: 'no-link', pdfValid: false, status: 0, href: '' }); continue
    }
    const kind = classify(href)
    let pdfValid = false, status = 0
    try { const r = await fetchPdf(href); status = r.status; pdfValid = r.pdfValid } catch { /* left as invalid */ }
    pubRows.push({ title: t.title, pubId: t.pubId, kind, pdfValid, status, href })
    console.log(`  [pub] ${kind.padEnd(6)} pdf:${pdfValid ? 'ok' : 'BAD'} "${t.title.slice(0, 34)}"`)
  }
  const pubRender = pubRows.filter(r => r.kind === 'render')
  console.log(`Publication page: ${pubRows.length} checked → stored:${pubRows.filter(r => r.kind === 'stored').length} render:${pubRender.length}`)

  // --- License Management surface (legacy /licensemanagement/ "All Articles" tab). ---
  // Post-COL-1410 signatures serve the stored file; older/pre-fix signatures still render from the
  // template. Render here is legacy history (same article renders on every surface), not a
  // regression — so we prove the stored mechanism is live and each stored PDF opens, not zero renders.
  const lmSample = parseInt(process.env.COL1607_LM_SAMPLE || '15', 10) || 15
  interface LmRow { title: string; pubId: string; kind: LinkKind; signed: string; pdfValid: boolean; status: number; href: string }
  await licenseManagementPage.navigate()
  await licenseManagementPage.validatePage()
  await licenseManagementPage.switchToTab('AllArticles')
  await licenseManagementPage.setPageSize(50).catch(() => {})
  const lmRows: LmRow[] = (await licenseManagementPage.getLicenceAgreementLinks()).map(l => ({
    title: l.title, pubId: pubIdOf(l.href), kind: classify(l.href),
    signed: (l.href.match(/_signed_(\d{8}-\d{6})/) || [])[1] || '', pdfValid: false, status: 0, href: l.href,
  }))
  for (const r of lmRows.filter(r => r.kind === 'stored').slice(0, lmSample)) {
    try { const x = await fetchPdf(r.href); r.status = x.status; r.pdfValid = x.pdfValid } catch { /* left as invalid */ }
    console.log(`  [lm] ${r.kind.padEnd(6)} pdf:${r.pdfValid ? 'ok' : 'BAD'} "${r.title.slice(0, 34)}"`)
  }
  const lmStored = lmRows.filter(r => r.kind === 'stored')
  const lmRender = lmRows.filter(r => r.kind === 'render')
  const lmBadPdf = lmStored.slice(0, lmSample).filter(r => !r.pdfValid)
  console.log(`License Management: ${lmRows.length} agreement links → stored:${lmStored.length} render:${lmRender.length} (legacy) | stored-checked:${Math.min(lmStored.length, lmSample)} bad-pdf:${lmBadPdf.length}`)

  // --- Excel report (one sheet per surface). ---
  const file = outputDir('col1607', `licence-links-${envConfig.getEnvironment()}-${new Date().toISOString().slice(0, 10)}.xlsx`)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.map(r => ({
    Title: r.title, Author: r.author, 'Link kind': r.kind, 'PDF valid': r.pdfValid, 'Author in PDF': r.authorInPdf, HTTP: r.status, Href: r.href, Note: r.note,
  }))), 'Licence links')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pubRows.length ? pubRows.map(r => ({
    Title: r.title, 'Publication id': r.pubId, 'Link kind': r.kind, 'PDF valid': r.pdfValid, HTTP: r.status, Href: r.href,
  })) : [{ Note: 'no publication-page rows' }]), 'Publication page')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(lmRows.length ? lmRows.map(r => ({
    Title: r.title, 'Publication id': r.pubId, 'Link kind': r.kind, Signed: r.signed, 'PDF valid': r.pdfValid, HTTP: r.status, Href: r.href,
  })) : [{ Note: 'no license-management rows' }]), 'License Management')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  XLSX.writeFile(wb, file)
  console.log(`Excel: ${file}`)

  // Sign-off assertions: found signed cards, none still render, every stored link is a valid PDF.
  expect(rows.length, 'no signed licence cards found to check').toBeGreaterThan(0)
  expect(renderRows.length, `these signed articles still serve a template render (PDFRequestHandler.ashx): ${renderRows.map(r => r.title).join(' | ')}`).toBe(0)
  expect(badPdf.length, `stored links that did not return a valid PDF: ${badPdf.map(r => r.title).join(' | ')}`).toBe(0)
  expect(pubRender.length, `publication-page links still on template render: ${pubRender.map(r => r.title).join(' | ')}`).toBe(0)
  // License Management: the stored mechanism must be live here, and every stored link a valid PDF.
  // (Render rows are legacy pre-fix signatures — reported, not failed.)
  expect(lmStored.length, 'License Management shows no stored-file licence links — the COL-1410 stored mechanism is not live on this surface').toBeGreaterThan(0)
  expect(lmBadPdf.length, `License Management stored links that did not return a valid PDF: ${lmBadPdf.map(r => r.title).join(' | ')}`).toBe(0)
})
