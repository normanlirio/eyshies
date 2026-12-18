/**
 * Page timing helpers for k6/browser.
 *
 * Two k6 quirks drive the design here, both confirmed against staging on 2026-09-10:
 *   - page.waitForNavigation() resolves before the navigation actually happens, and
 *     page.waitForURL() times out even once the URL has changed. Neither is usable,
 *     so we poll url + content marker instead.
 *   - performance.getEntriesByType('largest-contentful-paint') is always empty;
 *     LCP has to come from a PerformanceObserver with buffered:true.
 *
 * "Time to content" is the number that matters for this ticket: the load event fires
 * long before the SPA has rendered anything (7s vs 21s on staging), so load-event
 * timings badly understate what the user actually waits for.
 */
import {
  pageTtfb, pageDomReady, pageLoadComplete, pageFcp, pageLcp, pageRenderTime,
  pageTransferKb, pageRequestCount, pageTimeToContent, pageBlockingTime,
  pageLongTasks, pageInteractionLatency, pageErrors,
} from './metrics.js'

function readTimings() {
  var nav = performance.getEntriesByType('navigation')[0]
  var paint = performance.getEntriesByType('paint')
  var fcpEntry = null
  for (var i = 0; i < paint.length; i++) if (paint[i].name === 'first-contentful-paint') fcpEntry = paint[i]

  var resources = performance.getEntriesByType('resource')
  var bytes = (nav && nav.transferSize) || 0
  for (var j = 0; j < resources.length; j++) bytes += resources[j].transferSize || 0

  return {
    ttfb: nav ? nav.responseStart : 0,
    domReady: nav ? nav.domContentLoadedEventEnd : 0,
    loadComplete: nav ? nav.loadEventEnd : 0,
    fcp: fcpEntry ? fcpEntry.startTime : 0,
    requests: resources.length + 1,
    transferKb: bytes / 1024,
  }
}

function readLcp() {
  return new Promise(function (resolve) {
    var value = 0
    try {
      var observer = new PerformanceObserver(function (list) {
        var entries = list.getEntries()
        if (entries.length) value = entries[entries.length - 1].startTime
      })
      observer.observe({ type: 'largest-contentful-paint', buffered: true })
    } catch (err) { /* not supported — report 0 rather than fail the run */ }
    setTimeout(function () { resolve(value) }, 400)
  })
}

function readBlocking() {
  return new Promise(function (resolve) {
    var totalBlocking = 0
    var count = 0
    try {
      var observer = new PerformanceObserver(function (list) {
        var entries = list.getEntries()
        for (var i = 0; i < entries.length; i++) {
          totalBlocking += Math.max(0, entries[i].duration - 50)
          count++
        }
      })
      observer.observe({ type: 'longtask', buffered: true })
    } catch (err) { /* not supported — report 0 rather than fail the run */ }
    setTimeout(function () { resolve({ blockingMs: totalBlocking, longTasks: count }) }, 500)
  })
}

/** Poll until the URL looks right AND the page's content marker is on screen. */
export async function waitForContent(page, urlFragment, marker, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    let onTargetUrl = false
    try {
      onTargetUrl = urlFragment === null || page.url().indexOf(urlFragment) !== -1
    } catch (err) {
      onTargetUrl = false // context torn down mid-navigation
    }
    if (onTargetUrl) {
      try {
        await page.waitForSelector(marker, { state: 'visible', timeout: 3000 })
        return true
      } catch (err) { /* not rendered yet */ }
    }
    await page.waitForTimeout(250)
  }
  return false
}

/** Record everything we can about the page currently loaded. */
export async function record(page, pageType, timeToContentMs) {
  const tags = { page: pageType }
  pageErrors.add(false, tags)
  const timings = await page.evaluate(readTimings)
  const lcp = await page.evaluate(readLcp)
  const blocking = await page.evaluate(readBlocking)

  pageTtfb.add(timings.ttfb, tags)
  pageDomReady.add(timings.domReady, tags)
  if (timings.loadComplete > 0) pageLoadComplete.add(timings.loadComplete, tags)
  if (timings.fcp > 0) pageFcp.add(timings.fcp, tags)
  if (lcp > 0) {
    pageLcp.add(lcp, tags)
    pageRenderTime.add(Math.max(0, lcp - timings.ttfb), tags)
  }
  pageTransferKb.add(timings.transferKb, tags)
  pageRequestCount.add(timings.requests, tags)
  pageBlockingTime.add(blocking.blockingMs, tags)
  pageLongTasks.add(blocking.longTasks, tags)
  if (timeToContentMs !== null) pageTimeToContent.add(timeToContentMs, tags)

  console.log(
    pageType.padEnd(20) +
    ' content=' + (timeToContentMs === null ? '-' : Math.round(timeToContentMs) + 'ms') +
    ' ttfb=' + Math.round(timings.ttfb) + 'ms' +
    ' fcp=' + Math.round(timings.fcp) + 'ms' +
    ' lcp=' + Math.round(lcp) + 'ms' +
    ' load=' + Math.round(timings.loadComplete) + 'ms' +
    ' block=' + Math.round(blocking.blockingMs) + 'ms/' + blocking.longTasks + 'tasks' +
    ' ' + Math.round(timings.transferKb) + 'KB/' + timings.requests + 'req',
  )
  return timings
}

export function recordFailure(pageType, reason) {
  pageErrors.add(true, { page: pageType })
  console.warn(pageType + ' measurement failed: ' + reason)
}

function armInteractionProbe() {
  window.__perfInteraction = null
  window.addEventListener(
    'keydown',
    function () {
      var start = performance.now()
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          window.__perfInteraction = performance.now() - start
        })
      })
    },
    { once: true, capture: true },
  )
}

function readInteractionProbe() {
  return window.__perfInteraction
}

/**
 * Responsiveness, measured directly: keydown → the next frame actually painted.
 * This is what INP captures, but k6's browser_web_vital_inp only flushes on page
 * unload, which never happens in this flow — it reports a flat 0. Tab is used
 * because it repaints a focus ring while changing no data and submitting nothing.
 */
export async function nudge(page, pageType) {
  try {
    await page.evaluate(armInteractionProbe)
    await page.keyboard.press('Tab')
    await page.waitForTimeout(600)
    const latency = await page.evaluate(readInteractionProbe)
    if (typeof latency === 'number' && latency >= 0) {
      pageInteractionLatency.add(latency, { page: pageType })
    }
  } catch (err) { /* optional — never fail a measurement over it */ }
}
