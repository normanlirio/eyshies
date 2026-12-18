/**
 * The three workflows from COL-1483, driven in a real Chromium so we capture what a
 * user actually experiences:
 *
 *   1. Article List → click article      → /publication/{id}
 *   2. Article List → click author link  → /user/{id}
 *   3. People       → click Show profile → /user/{id}
 *
 * One VU, one browser, journeys strictly in sequence — the footprint of one person
 * clicking around. Auth cookies come from a protocol login in setup(), the same trick
 * the Playwright suite uses with storageState, so a login isn't re-timed every iteration.
 *
 * Read-only by construction: the only non-navigation interaction is an Escape keypress
 * to give INP something to measure. The Impersonate control on /user/{id} is never touched,
 * and no page content (names, emails) is ever written to the results.
 */
import { browser } from 'k6/browser'
import exec from 'k6/execution'
import { sleep } from 'k6'
import { cfg } from '../../performance/config/env.js'
import { login, browserCookies } from '../../performance/lib/auth.js'
import { browserThresholds } from '../../performance/config/thresholds.js'
import { waitForContent, record, recordFailure, nudge } from '../../performance/lib/browser-page.js'
import { journeyClickToReady } from '../../performance/lib/metrics.js'

const NAV_TIMEOUT = 120000
const CONTENT_TIMEOUT = 120000

const PAGE = {
  articleList: { url: 'app/article-list', marker: "div[class='article-card__info'] a[title]", fragment: '/app/article-list' },
  researchers: { url: 'researchers', marker: 'ul.researcher-list li.researcher', fragment: '/researchers' },
  publication: { marker: "div[class='bgWhite'] h1", fragment: '/publication/' },
  user: { marker: 'h1', fragment: '/user/' },
}

const CLICK = {
  articleTitle: "div[class='article-card__info'] a[title]",
  articleAuthor: "a[class='link article-card__author-name']",
  showProfile: 'ul.researcher-list li.researcher a[href*="/user/"]',
}

export const options = {
  scenarios: {
    journeys: {
      executor: 'per-vu-iterations',
      vus: 1,
      iterations: parseInt(__ENV.SAMPLE_SIZE || '10', 10),
      maxDuration: '3h',
      options: { browser: { type: 'chromium' } },
    },
  },
  thresholds: browserThresholds,
}

export function setup() {
  login(cfg)
  console.log(`Logged in to ${cfg.envName} (${cfg.host})`)
  return {}
}

/** Load a source page and time it until its content is actually on screen. */
async function open(page, spec, pageType) {
  const started = Date.now()
  await page.goto(`${cfg.baseUrl}${spec.url}`, { waitUntil: 'load', timeout: NAV_TIMEOUT })
  const ready = await waitForContent(page, spec.fragment, spec.marker, CONTENT_TIMEOUT)
  if (!ready) {
    recordFailure(pageType, `content marker "${spec.marker}" never appeared`)
    return false
  }
  await record(page, pageType, Date.now() - started)
  await nudge(page, pageType)
  return true
}

/**
 * Click the nth matching element and time it until the destination's content renders.
 * Rotating the index across iterations samples different records rather than
 * measuring the same row twenty times.
 */
async function clickThrough(page, selector, spec, pageType, index) {
  let handles = []
  try {
    handles = await page.$$(selector)
  } catch (err) {
    recordFailure(pageType, `selector "${selector}" failed: ${err}`)
    return false
  }
  if (handles.length === 0) {
    recordFailure(pageType, `nothing matched "${selector}"`)
    return false
  }

  const started = Date.now()
  await handles[index % handles.length].click()
  const ready = await waitForContent(page, spec.fragment, spec.marker, CONTENT_TIMEOUT)
  if (!ready) {
    recordFailure(pageType, 'destination never rendered')
    return false
  }

  const elapsed = Date.now() - started
  journeyClickToReady.add(elapsed, { page: pageType })
  await record(page, pageType, elapsed)
  await nudge(page, pageType)
  return true
}

/**
 * The author link opens the user page in a NEW TAB (same as the Playwright suite's
 * validateAuthorNewTab), so there is no navigation on the current page to wait for.
 * Measure on the popup, then close it.
 */
async function clickThroughPopup(context, page, selector, spec, pageType, index) {
  let handles = []
  try {
    handles = await page.$$(selector)
  } catch (err) {
    recordFailure(pageType, `selector "${selector}" failed: ${err}`)
    return false
  }
  if (handles.length === 0) {
    recordFailure(pageType, `nothing matched "${selector}"`)
    return false
  }

  const before = (await context.pages()).length
  const started = Date.now()
  await handles[index % handles.length].click()

  let popup = null
  const deadline = Date.now() + CONTENT_TIMEOUT
  while (Date.now() < deadline) {
    const pages = await context.pages()
    if (pages.length > before) {
      popup = pages[pages.length - 1]
      break
    }
    await page.waitForTimeout(200)
  }
  if (popup === null) {
    recordFailure(pageType, 'author link never opened a tab')
    return false
  }

  try {
    const ready = await waitForContent(popup, spec.fragment, spec.marker, CONTENT_TIMEOUT)
    if (!ready) {
      recordFailure(pageType, 'popup never rendered')
      return false
    }
    const elapsed = Date.now() - started
    journeyClickToReady.add(elapsed, { page: pageType })
    await record(popup, pageType, elapsed)
    await nudge(popup, pageType)
    return true
  } finally {
    await popup.close()
  }
}

export default async function () {
  const index = exec.scenario.iterationInTest
  // Fresh login per iteration — prod drops the session ~18 min in, and a long run
  // would otherwise spend its back half measuring the login page.
  const auth = login(cfg)
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } })
  await context.addCookies(browserCookies(auth.cookies, cfg.host))
  const page = await context.newPage()

  try {
    console.log(`--- iteration ${index + 1} ---`)

    if (await open(page, PAGE.articleList, 'article-list')) {
      await clickThrough(page, CLICK.articleTitle, PAGE.publication, 'publication', index)
    }
    sleep(cfg.thinkTime)

    if (await open(page, PAGE.articleList, 'article-list')) {
      await clickThroughPopup(context, page, CLICK.articleAuthor, PAGE.user, 'user-from-article', index)
    }
    sleep(cfg.thinkTime)

    if (await open(page, PAGE.researchers, 'researchers')) {
      await clickThrough(page, CLICK.showProfile, PAGE.user, 'user-from-people', index)
    }
    sleep(cfg.thinkTime)
  } catch (err) {
    recordFailure('journey', String(err))
  } finally {
    await page.close()
    await context.close()
  }
}
