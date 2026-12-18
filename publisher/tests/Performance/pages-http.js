/**
 * Server-time isolation: fetches only the HTML document, no sub-resources, no JS.
 * A slow TTFB here is unambiguously server-side. Pair with journeys-browser.js
 * (full user-perceived time) to split server cost from client render cost.
 *
 * Single VU, sequential, with think time — the footprint of one person browsing.
 */
import http from 'k6/http'
import { sleep } from 'k6'
import { cfg } from '../../performance/config/env.js'
import { login, ensureSession, reloginSession, isLoginPage } from '../../performance/lib/auth.js'
import { collectTargets } from '../../performance/lib/targets.js'
import { httpThresholds } from '../../performance/config/thresholds.js'
import { pageTtfb, pageLoadComplete, pageTransferKb, pageErrors } from '../../performance/lib/metrics.js'


export const options = {
  scenarios: {
    pages: {
      executor: 'per-vu-iterations',
      vus: 1,
      iterations: parseInt(__ENV.REPEATS || '3', 10),
      maxDuration: '2h',
    },
  },
  thresholds: httpThresholds,
}

export function setup() {
  const auth = login(cfg)
  return { targets: collectTargets(cfg, auth.token) }
}

function measure(url, pageType, targetId) {
  let res = http.get(url, { tags: { name: pageType, page: pageType } })

  // The session dies partway through a long prod run; re-establish it and retry
  // once so we lose one sample rather than every sample after that point.
  if (isLoginPage(res.body)) {
    console.warn(`session expired at ${pageType} ${targetId} — re-authenticating`)
    reloginSession(cfg)
    res = http.get(url, { tags: { name: pageType, page: pageType } })
  }

  const ok = res.status === 200 && !isLoginPage(res.body)

  pageErrors.add(!ok, { page: pageType })
  if (ok) {
    pageTtfb.add(res.timings.waiting, { page: pageType })
    pageLoadComplete.add(res.timings.duration, { page: pageType })
    pageTransferKb.add(res.body.length / 1024, { page: pageType })
  } else if (isLoginPage(res.body)) {
    console.warn(`${pageType} ${targetId} → still the login page after re-authenticating`)
  } else {
    console.warn(`${pageType} ${targetId} → HTTP ${res.status}`)
  }

  sleep(cfg.thinkTime)
}

export default function (data) {
  ensureSession(cfg)
  const { publications, users, researcherProfiles } = data.targets

  measure(`${cfg.baseUrl}researchers`, 'researchers', '-')

  for (const id of publications) measure(`${cfg.baseUrl}publication/${id}`, 'publication', id)
  for (const id of users) measure(`${cfg.baseUrl}user/${id}/`, 'user-from-article', id)
  for (const id of researcherProfiles) measure(`${cfg.baseUrl}user/${id}/`, 'user-from-people', id)
}
