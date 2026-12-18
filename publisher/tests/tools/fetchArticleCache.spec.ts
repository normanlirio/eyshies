/**
 * fetchArticleCache.spec.ts
 * Fetches ALL articles from the API (all statuses) and saves them to a local
 * JSON cache file. Subsequent test runs (OldVsNew, lifecycle checks, etc.) read
 * from this cache instead of making hundreds of live API calls.
 *
 * Strategy:
 *   1. Year pre-check  — one probe per year; if 0 articles, all 12 months are
 *      marked done instantly (avoids ~180 silent API calls for empty years).
 *   2. Month-by-month  — for years that have articles, each month is fetched
 *      separately so no single query approaches the ~2 500 offset+rows cap on
 *      the api-platform-prod endpoint.
 *
 * Supports resume: checkpoint v3 tracks progress per status + month-chunk.
 *
 * Run:
 *   npx playwright test tests/fetchArticleCache.spec.ts --project=chromium --reporter=line
 *
 * Output:
 *   src/data/generated/article-cache-{profileId}.json
 */

import { test } from '@playwright/test'
import { envConfig } from '../../src/config/environment.config'
import { LoginPage } from '../../src/pages/LoginPage'
import { ArticleAPIItem } from '../../src/helpers/types/article.types'
import { saveArticleCache } from '../../src/utils/articleCache'
import * as fs from 'fs'
import * as path from 'path'

// ─── Config ──────────────────────────────────────────────────────────────────

const PAGE_SIZE        = 100
const REQUEST_TIMEOUT  = 60_000
const STATUSES         = ['Submitted', 'Accepted', 'Published', 'Cancelled']
const MAX_RETRIES      = 3
const RETRY_DELAY_MS   = 5_000
const CHUNK_YEAR_START = 2019
const CHUNK_YEAR_END   = new Date().getFullYear() + 1  // inclusive — catches future-dated articles

function fetchCheckpointFile(profileId: string): string {
  const safeProfile = profileId.toLowerCase().replace(/[^a-z0-9_-]/g, '_') || 'default'
  return path.resolve(`src/data/generated/fetch-checkpoint-${safeProfile}.json`)
}

// Per-status date filter fields used for sub-queries.
// Cancelled articles use submission date (no cancellation-date filter in API).
const STATUS_DATE_FILTER: Record<string, { start: string; end: string }> = {
  Submitted: { start: 'submissionDateStart', end: 'submissionDateEnd' },
  Accepted:  { start: 'acceptanceDateStart', end: 'acceptanceDateEnd' },
  Published: { start: 'publishedDateStart',  end: 'publishedDateEnd'  },
  Cancelled: { start: 'submissionDateStart', end: 'submissionDateEnd' },
}

const pad  = (n: number) => String(n).padStart(2, '0')
const monthKey = (y: number, m: number) => `${y}-${pad(m)}`

/** ISO range for a single calendar month (start inclusive, end exclusive). */
function monthRange(year: number, month: number): [string, string] {
  const ny = month === 12 ? year + 1 : year
  const nm = month === 12 ? 1 : month + 1
  return [`${year}-${pad(month)}-01T00:00:00`, `${ny}-${pad(nm)}-01T00:00:00`]
}

/** ISO range for a full calendar year (start inclusive, end exclusive). */
const yearRange = (y: number): [string, string] => [`${y}-01-01T00:00:00`, `${y + 1}-01-01T00:00:00`]

// ─── Types ───────────────────────────────────────────────────────────────────

interface MonthChunk {
  key: string
  nextOffset: number
  done: boolean
  count: number
}

interface StatusCheckpoint {
  done: boolean
  chunks: Record<string, MonthChunk>
}

interface FetchCheckpoint {
  version: 3
  statuses: Record<string, StatusCheckpoint>
  articles: ArticleAPIItem[]
}

// ─── Checkpoint helpers ────────────────────────────────────────────────────────

function loadFetchCheckpoint(file: string): FetchCheckpoint | null {
  try {
    if (fs.existsSync(file)) {
      const raw = JSON.parse(fs.readFileSync(file, 'utf-8'))
      if (raw.version !== 3) {
        console.log(`Checkpoint v${raw.version ?? 1} detected — discarding, restarting with month-chunk approach`)
        return null
      }
      const cp = raw as FetchCheckpoint
      const remaining = STATUSES.filter(s => !cp.statuses[s]?.done)
      console.log(`Resuming checkpoint v3: ${cp.articles.length} articles cached, remaining: ${remaining.join(', ')}`)
      return cp
    }
  } catch {}
  return null
}

function saveFetchCheckpoint(file: string, cp: FetchCheckpoint): void {
  const dir = path.dirname(file)
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(file, JSON.stringify(cp))
}

function clearFetchCheckpoint(file: string): void {
  if (fs.existsSync(file)) fs.unlinkSync(file)
}

// ─── Test ─────────────────────────────────────────────────────────────────────

test('Fetch all articles and save to cache', async ({ page }) => {
  test.setTimeout(60 * 60 * 1000) // 60 min — resumes via checkpoint if timeout is hit

  const config = envConfig.getConfig()
  const apiUrl  = `${config.api.baseUrl}/core/articles/search`
  const params  = `profileId=${config.api.profileId}&userId=${config.api.userId}`
  const origin  = new URL(config.baseUrl).origin
  const checkpointFile = fetchCheckpointFile(config.api.profileId)
  console.log(`Profile: "${config.api.profileId}" | Checkpoint: ${checkpointFile}`)
  let authHeaders: Record<string, string> = { 'Content-Type': 'application/json' }

  // ── Capture auth header (always update — handles token refresh mid-run) ──
  let resolveCapture!: () => void
  const capturedRequest = new Promise<void>(resolve => { resolveCapture = resolve })

  page.on('request', req => {
    if (req.url().includes(config.api.baseUrl) && req.method() === 'POST') {
      const hdrs = req.headers()
      if (hdrs['authorization']) {
        const isFirstCapture = !authHeaders['Authorization']
        authHeaders = { 'Content-Type': 'application/json', 'Authorization': hdrs['authorization'] }
        if (isFirstCapture) {
          console.log(`Auth captured: ${hdrs['authorization'].substring(0, 50)}...`)
          resolveCapture()
        }
      }
    }
  })

  // ── Re-auth helper ────────────────────────────────────────────────────────
  const reAuth = async () => {
    console.warn('\nRe-authenticating to refresh token...')
    const prevToken = authHeaders['Authorization'] ?? ''
    await page.goto(`${origin}/app/article-list`, { waitUntil: 'commit' }).catch(() => {})
    const deadline = Date.now() + 20000
    while (Date.now() < deadline) {
      if (authHeaders['Authorization'] && authHeaders['Authorization'] !== prevToken) break
      await page.waitForTimeout(500)
    }
    console.warn(`Token after re-auth: ${authHeaders['Authorization']?.substring(0, 50) ?? '(none)'}...`)
  }

  // ── Login ────────────────────────────────────────────────────────────────
  const loginPage = new LoginPage(page)
  await loginPage.navigate()
  await loginPage.loginWithDefaultCredentials()
  await page.waitForURL(url => !url.href.includes('/login'), { timeout: 30000 }).catch(() => {})
  await page.goto(`${origin}/app/article-list`, { waitUntil: 'commit' }).catch(() => {})
  await Promise.race([capturedRequest, page.waitForTimeout(20000)])
  console.log(`Auth headers: ${JSON.stringify(Object.keys(authHeaders))}`)

  // ── Load checkpoint ──────────────────────────────────────────────────────
  const checkpoint: FetchCheckpoint = loadFetchCheckpoint(checkpointFile) ?? {
    version: 3,
    statuses: {} as Record<string, StatusCheckpoint>,
    articles: [] as ArticleAPIItem[],
  }

  const allArticles: ArticleAPIItem[] = checkpoint.articles

  // ── Helpers ──────────────────────────────────────────────────────────────

  const buildPayload = (status: string, offset: number, dateStart: string, dateEnd: string) => {
    const f = STATUS_DATE_FILTER[status]
    return {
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
        status,
        [f.start]: dateStart,
        [f.end]:   dateEnd,
      }
    }
  }

  /** POST with retries; re-auths on 2nd attempt. Returns null after MAX_RETRIES failures. */
  const postWithRetry = async (label: string, status: string, offset: number, dateStart: string, dateEnd: string) => {
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      const r = await page.request.post(`${apiUrl}?${params}`, {
        data: buildPayload(status, offset, dateStart, dateEnd),
        headers: authHeaders,
        timeout: REQUEST_TIMEOUT,
      })
      if (r.status() === 200) return r

      let snippet = ''
      try { snippet = (await r.text()).substring(0, 300).replace(/\s+/g, ' ') } catch {}
      console.warn(`[${label}] offset ${offset} → HTTP ${r.status()} (attempt ${attempt}/${MAX_RETRIES}): ${snippet}`)

      if (attempt < MAX_RETRIES) {
        if (attempt === 2) await reAuth()
        else await page.waitForTimeout(RETRY_DELAY_MS)
      }
    }
    console.warn(`[${label}] offset ${offset} → failed after ${MAX_RETRIES} attempts, skipping`)
    return null
  }

  // ── Fetch each status ────────────────────────────────────────────────────
  for (const status of STATUSES) {
    const statusCp: StatusCheckpoint = checkpoint.statuses[status] ?? { done: false, chunks: {} }

    if (statusCp.done) {
      const total = Object.values(statusCp.chunks).reduce((s, c) => s + c.count, 0)
      console.log(`[${status}] ✓ already complete (${total} articles) — skipping`)
      continue
    }

    console.log(`\n[${status}] Scanning ${CHUNK_YEAR_START}–${CHUNK_YEAR_END}...`)
    let statusTotal = 0

    for (let year = CHUNK_YEAR_START; year <= CHUNK_YEAR_END; year++) {

      // All 12 months already done (resume case) — tally and skip
      const allDone = Array.from({ length: 12 }, (_, i) => i + 1)
        .every(m => statusCp.chunks[monthKey(year, m)]?.done)
      if (allDone) {
        statusTotal += Array.from({ length: 12 }, (_, i) => i + 1)
          .reduce((s, m) => s + (statusCp.chunks[monthKey(year, m)]?.count ?? 0), 0)
        continue
      }

      // ── Year pre-check: skip all 12 months if year is empty ─────────────
      const [yrStart, yrEnd] = yearRange(year)
      const yearProbe = await postWithRetry(`${status}:${year}`, status, 0, yrStart, yrEnd)
      if (!yearProbe) {
        console.warn(`[${status}:${year}] year probe failed — skipping year`)
        continue
      }
      const yearCount: number = (await yearProbe.json()).articlesMatchedCount ?? 0

      if (yearCount === 0) {
        for (let m = 1; m <= 12; m++) {
          const k = monthKey(year, m)
          statusCp.chunks[k] = { key: k, nextOffset: 0, done: true, count: 0 }
        }
        checkpoint.statuses[status] = statusCp
        saveFetchCheckpoint(checkpointFile, checkpoint)
        continue  // silent — no articles this year
      }

      console.log(`[${status}:${year}] ${yearCount} articles — fetching month by month`)

      // ── Month-by-month fetch ─────────────────────────────────────────────
      for (let month = 1; month <= 12; month++) {
        const key   = monthKey(year, month)
        const chunk: MonthChunk = statusCp.chunks[key] ?? { key, nextOffset: 0, done: false, count: 0 }

        if (chunk.done) { statusTotal += chunk.count; continue }

        const [mStart, mEnd] = monthRange(year, month)
        let monthTotal = 0

        if (chunk.nextOffset === 0) {
          const firstRes = await postWithRetry(key, status, 0, mStart, mEnd)
          if (!firstRes) { console.warn(`[${key}] cannot fetch first page — skipping`); continue }

          const firstBody = await firstRes.json()
          monthTotal = firstBody.articlesMatchedCount ?? firstBody.articlesTotalCount ?? 0

          if (monthTotal === 0) {
            chunk.done = true
            statusCp.chunks[key] = chunk
            checkpoint.statuses[status] = statusCp
            saveFetchCheckpoint(checkpointFile, checkpoint)
            continue
          }

          allArticles.push(...(firstBody.articles ?? []))
          chunk.count    += (firstBody.articles ?? []).length
          chunk.nextOffset = PAGE_SIZE
          statusCp.chunks[key] = chunk
          checkpoint.statuses[status] = statusCp
          saveFetchCheckpoint(checkpointFile, checkpoint)
          process.stdout.write(`\r[${key}] ${chunk.count} / ${monthTotal}   `)

        } else {
          const probeRes = await postWithRetry(key, status, 0, mStart, mEnd)
          monthTotal = probeRes
            ? ((await probeRes.json()).articlesMatchedCount ?? chunk.nextOffset + PAGE_SIZE)
            : chunk.nextOffset + PAGE_SIZE
          process.stdout.write(`\r[${key}] ${chunk.count} / ${monthTotal} (resuming)   `)
        }

        for (let offset = chunk.nextOffset; offset < monthTotal; offset += PAGE_SIZE) {
          const res = await postWithRetry(key, status, offset, mStart, mEnd)
          if (!res) continue

          const body     = await res.json()
          const articles: ArticleAPIItem[] = body.articles ?? []
          if (articles.length === 0) break

          allArticles.push(...articles)
          chunk.count    += articles.length
          chunk.nextOffset = offset + PAGE_SIZE
          statusCp.chunks[key] = chunk
          checkpoint.statuses[status] = statusCp
          saveFetchCheckpoint(checkpointFile, checkpoint)
          process.stdout.write(`\r[${key}] ${chunk.count} / ${monthTotal}   `)
        }

        chunk.done = true
        statusCp.chunks[key] = chunk
        statusTotal += chunk.count
        checkpoint.statuses[status] = statusCp
        saveFetchCheckpoint(checkpointFile, checkpoint)
        if (chunk.count > 0) console.log(`\n[${key}] ✓ ${chunk.count} articles`)
      }
    }

    statusCp.done = true
    checkpoint.statuses[status] = statusCp
    saveFetchCheckpoint(checkpointFile, checkpoint)
    console.log(`\n[${status}] ✓ ${statusTotal} total articles`)
  }

  // ── Deduplicate and save cache ───────────────────────────────────────────
  const merged = [...new Map(allArticles.map(a => [a.articleId, a])).values()]
  saveArticleCache(merged)
  clearFetchCheckpoint(checkpointFile)

  console.log('\n📊 Summary by status:')
  for (const [s, count] of Object.entries(
    merged.reduce<Record<string, number>>((acc, a) => {
      const k = a.articleStatus ?? 'Unknown'
      acc[k] = (acc[k] ?? 0) + 1
      return acc
    }, {})
  )) {
    console.log(`  ${s}: ${count}`)
  }
  console.log(`  TOTAL: ${merged.length}`)
})
