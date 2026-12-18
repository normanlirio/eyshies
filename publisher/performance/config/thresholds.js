/**
 * PROVISIONAL. The first prod run is a calibration run — these are loose guard-rails
 * that catch "something is badly wrong", not agreed targets. Replace with
 * baseline + margin once we have Thieme prod numbers and Romy has signed off.
 *
 * The per-page entries exist for a second reason: k6 only breaks a tagged metric out
 * per tag value in the end-of-test summary if a threshold declares that submetric.
 * Declaring them is what produces the per-page comparison table we actually want.
 */

export const PAGE_TYPES = [
  'article-list',
  'researchers',
  'publication',
  'user-from-article',
  'user-from-people',
]

const GUARD_RAILS = {
  page_time_to_content: 60000,
  page_ttfb: 15000,
  page_lcp: 30000,
}

function perPage(metrics) {
  const out = {}
  for (const pageType of PAGE_TYPES) {
    for (const metric of Object.keys(metrics)) {
      out[`${metric}{page:${pageType}}`] = [`p(95)<${metrics[metric]}`]
    }
  }
  return out
}

export const httpThresholds = {
  page_errors: ['rate<0.01'],
  http_req_failed: ['rate<0.01'],
  ...perPage({ page_ttfb: GUARD_RAILS.page_ttfb }),
}

export const browserThresholds = {
  page_errors: ['rate<0.05'],
  page_interaction_latency: ['p(95)<500'],
  ...perPage(GUARD_RAILS),
  ...Object.fromEntries(
    PAGE_TYPES.map((p) => [`journey_click_to_ready{page:${p}}`, ['p(95)<60000']]),
  ),
}
