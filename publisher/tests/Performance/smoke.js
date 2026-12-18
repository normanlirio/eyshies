import { check, sleep } from 'k6'
import http from 'k6/http'
import { cfg } from '../../performance/config/env.js'
import { login, ensureSession, isLoginPage } from '../../performance/lib/auth.js'
import { collectTargets } from '../../performance/lib/targets.js'

export const options = {
  vus: 1,
  iterations: 1,
  thresholds: { checks: ['rate==1'] },
}

export function setup() {
  const auth = login(cfg)
  console.log(`Logged in to ${cfg.envName} (${cfg.host}) in ${Math.round(auth.duration)}ms`)
  return { targets: collectTargets(cfg, auth.token) }
}

export default function (data) {
  ensureSession(cfg)
  const { publications, users, researcherProfiles } = data.targets

  const pages = [
    ['article-list (SPA shell)', `${cfg.baseUrl}app/article-list`],
    ['invoice-list (SPA shell)', `${cfg.baseUrl}app/invoice-list`],
    ['researchers (People)', `${cfg.baseUrl}researchers`],
    ['publication', `${cfg.baseUrl}publication/${publications[0]}`],
    ['user (from author link)', `${cfg.baseUrl}user/${users[0]}/`],
  ]
  if (researcherProfiles.length) {
    pages.push(['user (from People profile)', `${cfg.baseUrl}user/${researcherProfiles[0]}/`])
  }

  for (const [label, url] of pages) {
    const res = http.get(url, { tags: { name: label } })
    check(res, {
      [`${label} → 200`]: (r) => r.status === 200,
      [`${label} → authenticated (not the login page)`]: (r) => !isLoginPage(r.body),
    })
    console.log(
      `${label.padEnd(28)} ${res.status}  ttfb=${Math.round(res.timings.waiting)}ms  ` +
      `total=${Math.round(res.timings.duration)}ms  ${Math.round(res.body.length / 1024)}KB`,
    )
    sleep(1)
  }
}
