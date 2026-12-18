/**
 * checkLifecycle.spec.ts
 * Logs in to Emerald prod, then scans ALL Published articles via the API
 * and reports every lifecycle date violation.
 *
 * Supports resume: progress is saved to a checkpoint file after each page.
 * If the scan is interrupted, re-running will pick up from the last saved offset.
 * Delete the checkpoint file to start fresh.
 *
 * Run:
 *   npx playwright test tests/checkLifecycle.spec.ts --project=chromium --reporter=line
 */

import { test, expect } from '@playwright/test'
import { envConfig } from '../../src/config/environment.config'
import { LoginPage } from '../../src/pages/LoginPage'
import * as fs from 'fs'
import * as path from 'path'

const PAGE_SIZE = 100
const CHECKPOINT_FILE = path.resolve('src/data/generated/lifecycle-checkpoint.json')
const REQUEST_TIMEOUT = 60000

interface ArticleItem {
  articleId: string
  status?: string
  dateSubmitted?: string | null
  dateAccepted?: string | null
  datePublished?: string | null
  [key: string]: any
}

interface Violation {
  articleId: string
  dateSubmitted?: string | null
  dateAccepted?: string | null
  datePublished?: string | null
  violations: string[]
}

interface Checkpoint {
  nextOffset: number
  total: number
  failures: Violation[]
}

function checkLifecycle(article: ArticleItem): Violation | null {
  const { articleId, dateSubmitted, dateAccepted, datePublished } = article
  const found: string[] = []

  const sub = dateSubmitted ? new Date(dateSubmitted).getTime() : null
  const acc = dateAccepted  ? new Date(dateAccepted).getTime()  : null
  const pub = datePublished ? new Date(datePublished).getTime() : null

  if (sub !== null && acc !== null && sub > acc)
    found.push(`dateSubmitted (${dateSubmitted}) > dateAccepted (${dateAccepted})`)

  if (acc !== null && pub !== null && acc > pub)
    found.push(`dateAccepted (${dateAccepted}) > datePublished (${datePublished})`)

  if (sub !== null && pub !== null && sub > pub)
    found.push(`dateSubmitted (${dateSubmitted}) > datePublished (${datePublished})`)

  return found.length
    ? { articleId, dateSubmitted, dateAccepted, datePublished, violations: found }
    : null
}

function loadCheckpoint(): Checkpoint | null {
  try {
    if (fs.existsSync(CHECKPOINT_FILE)) {
      const data = JSON.parse(fs.readFileSync(CHECKPOINT_FILE, 'utf-8'))
      console.log(`Resuming from checkpoint: offset ${data.nextOffset} / ${data.total}, ${data.failures.length} violation(s) already found`)
      return data
    }
  } catch {}
  return null
}

function saveCheckpoint(cp: Checkpoint): void {
  const dir = path.dirname(CHECKPOINT_FILE)
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(CHECKPOINT_FILE, JSON.stringify(cp, null, 2))
}

function clearCheckpoint(): void {
  if (fs.existsSync(CHECKPOINT_FILE)) fs.unlinkSync(CHECKPOINT_FILE)
}

test('Scan all Published articles for lifecycle violations', async ({ page }) => {
  test.setTimeout(60 * 60 * 1000)
  const config = envConfig.getConfig()

  const apiUrl = `${config.api.baseUrl}/core/articles/search`
  const params = `profileId=${config.api.profileId}&userId=${config.api.userId}`
  const origin = new URL(config.baseUrl).origin
  let authHeaders: Record<string, string> = { 'Content-Type': 'application/json' }

  // --- Capture auth header ---
  let resolveCapture!: () => void
  const capturedRequest = new Promise<void>(resolve => { resolveCapture = resolve })

  page.on('request', req => {
    if (req.url().includes(config.api.baseUrl) && req.method() === 'POST') {
      const hdrs = req.headers()
      if (hdrs['authorization'] && !authHeaders['Authorization']) {
        authHeaders = {
          'Content-Type': 'application/json',
          'Authorization': hdrs['authorization'],
        }
        console.log(`Captured auth: ${hdrs['authorization'].substring(0, 50)}...`)
        resolveCapture()
      }
    }
  })

  // --- Login ---
  const loginPage = new LoginPage(page)
  await loginPage.navigate()
  await loginPage.loginWithDefaultCredentials()
  await page.waitForURL(url => !url.href.includes('/login'), { timeout: 30000 }).catch(() => {})
  console.log(`Post-login URL: ${page.url()}`)

  await page.goto(`${origin}/app/article-list`, { waitUntil: 'commit' }).catch(() => {})
  await Promise.race([capturedRequest, page.waitForTimeout(20000)])
  console.log(`Auth headers captured: ${JSON.stringify(Object.keys(authHeaders))}`)

  const payload = (offset: number) => ({
    offset,
    rows: PAGE_SIZE,
    searchQuery: '',
    sortField: 'Date',
    sortOrder: 'Ascending',
    filter: {
      journalIds: [],
      submissionDateStart: null,
      submissionDateEnd: null,
      acceptanceDateStart: null,
      acceptanceDateEnd: null,
      publishedDateStart: null,
      publishedDateEnd: null,
      institutionalAgreementIds: [],
      affiliatedOrganizationIds: [],
      status: 'Published'
    }
  })

  // --- Load checkpoint or start fresh ---
  const checkpoint = loadCheckpoint()
  const failures: Violation[] = checkpoint?.failures ?? []
  let startOffset = checkpoint?.nextOffset ?? 0
  let total = checkpoint?.total ?? 0
  let scanned = startOffset

  // If starting fresh, fetch page 0 to get total
  if (!checkpoint) {
    const firstRes = await page.request.post(`${apiUrl}?${params}`, {
      data: payload(0),
      headers: authHeaders,
      timeout: REQUEST_TIMEOUT
    })
    expect(firstRes.status()).toBe(200)
    const firstBody = await firstRes.json()

    total = firstBody.articlesMatchedCount ?? firstBody.articlesTotalCount ?? firstBody.total ?? firstBody.totalCount ?? 0
    const firstItems: ArticleItem[] = firstBody.articles ?? firstBody.data?.articles ?? firstBody.items ?? []
    console.log(`Total Published articles: ${total}  |  Pages to scan: ${Math.ceil(total / PAGE_SIZE)}`)

    for (const article of firstItems) {
      const v = checkLifecycle(article)
      if (v) failures.push(v)
    }
    scanned += firstItems.length
    startOffset = PAGE_SIZE
    saveCheckpoint({ nextOffset: startOffset, total, failures })
    process.stdout.write(`\rScanned: ${scanned} / ${total}  |  Violations: ${failures.length}`)
  } else {
    console.log(`Total Published articles: ${total}  |  Pages remaining: ${Math.ceil((total - startOffset) / PAGE_SIZE)}`)
    process.stdout.write(`\rScanned: ${scanned} / ${total}  |  Violations: ${failures.length}`)
  }

  // --- Scan remaining pages ---
  for (let offset = startOffset; offset < total; offset += PAGE_SIZE) {
    const res = await page.request.post(`${apiUrl}?${params}`, {
      data: payload(offset),
      headers: authHeaders,
      timeout: REQUEST_TIMEOUT
    })
    expect(res.status()).toBe(200)
    const body = await res.json()
    const articles: ArticleItem[] = body.articles ?? body.data?.articles ?? body.items ?? []

    for (const article of articles) {
      const v = checkLifecycle(article)
      if (v) failures.push(v)
    }
    scanned += articles.length
    saveCheckpoint({ nextOffset: offset + PAGE_SIZE, total, failures })
    process.stdout.write(`\rScanned: ${scanned} / ${total}  |  Violations: ${failures.length}`)

    if (articles.length === 0) break
  }

  // --- Final report ---
  clearCheckpoint()
  console.log('\n\n' + '─'.repeat(100))
  if (failures.length === 0) {
    console.log('✅  No lifecycle violations found across all Published articles.')
  } else {
    console.log(`❌  Found ${failures.length} lifecycle violation(s):\n`)
    for (const f of failures) {
      console.log(`Article ID  : ${f.articleId}`)
      console.log(`  Submitted : ${f.dateSubmitted ?? '—'}`)
      console.log(`  Accepted  : ${f.dateAccepted  ?? '—'}`)
      console.log(`  Published : ${f.datePublished ?? '—'}`)
      for (const v of f.violations) {
        console.log(`  ❌ ${v}`)
      }
      console.log('─'.repeat(100))
    }
    console.log(`\nTotal violations: ${failures.length} out of ${scanned} articles scanned`)
  }
})
