import { test } from '../../src/fixtures/base.fixture'
import * as fs from 'fs'
import * as path from 'path'
import type { ArticleAPIItem } from '../../src/helpers/types/article.types'
import { envConfig } from '../../src/config/environment.config'

// COL-2429 Q1 discovery (read-only): find corresponding authors with 2+ articles under different
// affiliations, impersonate each, and record their profile affiliation vs their newest article.
const MAX_PROFILES = 25
const OUT = process.env.COL2429_OUT ?? path.resolve('output/col2429/affiliation-discovery.json')

const norm = (s: string | null | undefined) => (s ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
const redact = (s: string) => s.replace(/[^\s@]+@[^\s@]+/g, '[email]')

test('COL-2429 Q1 — profile affiliation vs newest article (discovery)', async ({ publicationPage, userPage, dashboardPage, page }) => {
  test.setTimeout(30 * 60 * 1000)
  await publicationPage.navigateWithAuth()
  const articles = await publicationPage.getAllArticlesForComparison()

  const byAuthor = new Map<string, ArticleAPIItem[]>()
  for (const a of articles) {
    if (!a.authorId) continue
    byAuthor.set(a.authorId, [...(byAuthor.get(a.authorId) ?? []), a])
  }

  // COL2429_IDS targets specific manuscripts (e.g. the COL-2505 test articles) instead of discovery.
  const targetIds = (process.env.COL2429_IDS ?? '').split(',').map(s => s.trim()).filter(Boolean)
  const candidates = [...byAuthor.entries()]
    .map(([authorId, list]) => ({
      authorId,
      list: [...list].sort((x, y) => (x.dateCreated ?? '').localeCompare(y.dateCreated ?? '')),
    }))
    .filter(c => targetIds.length
      ? c.list.some(a => targetIds.includes(a.manuscriptId ?? ''))
      : new Set(c.list.map(a => norm(a.institutionName)).filter(Boolean)).size >= 2)
  if (targetIds.length) {
    const found = new Set(articles.map(a => a.manuscriptId))
    console.log(`Target manuscripts missing from API: ${targetIds.filter(id => !found.has(id)).join(', ') || 'none'}`)
  }

  console.log(`Articles: ${articles.length} | authors: ${byAuthor.size} | with differing affiliations: ${candidates.length}`)

  const baseUrl = envConfig.getConfig().baseUrl
  // The edit page prefills the logged-in user's current organisation; we read it and never submit.
  const readOrg = async () => {
    await page.goto(`${baseUrl}UserUpdateOrganization/`, { waitUntil: 'domcontentloaded' })
    const org = page.locator('input[name="UpdateUserOrganizationFromRingGold"]')
    await org.waitFor({ state: 'visible', timeout: 60000 })
    return (await org.inputValue()).trim()
  }

  const results = []
  for (const c of candidates.slice(0, MAX_PROFILES)) {
    await userPage.goToUserProfile(c.authorId)
    const fullName = ((await page.locator('p:has(strong:text("Full Name")) em').textContent()) ?? '').trim()
    // Brand-new users don't always land on /dashboard after impersonation; the header is what matters.
    await userPage.impersonateUser().catch(() => {})
    await page.getByRole('link', { name: /my profile/i }).waitFor({ state: 'visible', timeout: 60000 })
    console.log(`Landed on ${page.url()} after impersonating`)
    await dashboardPage.dismissPrivacyPopup()
    // The header shows the logged-in user's name with their profile affiliation right under it.
    const lines = (await page.locator('body').innerText()).split(/\r?\n/).map(l => l.trim()).filter(Boolean)
    const myProfileIdx = lines.findIndex(l => /^my profile$/i.test(l))
    const prevLine = myProfileIdx > 0 ? lines[myProfileIdx - 1] : '(not found)'
    // Users with no profile affiliation are forced onto Update affiliation and show only their name.
    const forcedToUpdate = page.url().includes('UserUpdateOrganization')
    const headerAffiliation = norm(prevLine) === norm(fullName) ? '(none)' : prevLine
    const editPageAffiliation = targetIds.length ? (forcedToUpdate ? '(forced to Update affiliation, empty)' : '(skipped)')
      : await readOrg().catch(e => `(error: ${String(e).slice(0, 80)})`)
    if (!forcedToUpdate) await dashboardPage.goToUserDashboard()
    await dashboardPage.exitUserView()

    const newest = c.list[c.list.length - 1]
    results.push({
      authorId: c.authorId,
      fullName,
      articles: c.list.map(a => ({
        manuscriptId: a.manuscriptId,
        status: a.articleStatus,
        dateCreated: a.dateCreated,
        institution: a.institutionName,
      })),
      newestInstitution: newest.institutionName,
      headerAffiliation: redact(headerAffiliation),
      editPageAffiliation: redact(editPageAffiliation),
    })
    console.log(`${fullName} (${c.authorId}) | newest article: ${newest.institutionName} | header: ${headerAffiliation} | edit page: ${editPageAffiliation}`)
  }

  fs.mkdirSync(path.dirname(OUT), { recursive: true })
  fs.writeFileSync(OUT, JSON.stringify({ env: process.env.ENVIRONMENT, totalArticles: articles.length, candidates: candidates.length, results }, null, 2))
  console.log(`Wrote ${results.length} profiles → ${OUT}`)
})
