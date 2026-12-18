import http from 'k6/http'
import { fail } from 'k6'

/**
 * Classic form login. Verified 2026-09-10: this single POST returns the full cookie
 * set including platform_token (the SPA's Bearer JWT) — no OIDC redirect chase needed.
 * Token lifetime is 60 min, so long runs must re-login.
 */
export function login(cfg) {
  const res = http.post(
    `${cfg.baseUrl}post.aspx`,
    { _function: 'userlogin', _returnto: '/dashboard/', email: cfg.username, password: cfg.password },
    { redirects: 0, tags: { name: 'login' } },
  )

  if (res.status !== 302) fail(`Login failed: expected 302, got ${res.status}`)

  const jar = http.cookieJar()
  const cookies = jar.cookiesForURL(cfg.baseUrl)
  const token = cookies.platform_token ? cookies.platform_token[0] : null
  if (!token) fail('Login succeeded but no platform_token cookie was returned')

  return {
    token,
    cookies: Object.keys(cookies).map((name) => ({ name, value: cookies[name][0] })),
    duration: res.timings.duration,
  }
}

/** Shape the login cookies for k6/browser's context.addCookies(). */
export function browserCookies(cookies, host) {
  return cookies.map((c) => ({ name: c.name, value: c.value, domain: host, path: '/', secure: true, sameSite: 'Lax' }))
}

export function apiHeaders(token) {
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
}

/**
 * k6's cookie jar is per-VU and setup() runs in its own context, so a login done in
 * setup() does NOT authenticate the VUs. Every VU must establish its own session or
 * it silently measures the login page instead of the real one.
 */
let vuSession = null
export function ensureSession(cfg) {
  if (vuSession === null) vuSession = login(cfg)
  return vuSession
}

/** Thieme prod drops the session roughly 18 min in, so a long run must re-login. */
export function reloginSession(cfg) {
  vuSession = login(cfg)
  return vuSession
}

/** Guard against the above: the login page is ~20KB and carries this form id. */
export function isLoginPage(body) {
  return typeof body === 'string' && body.indexOf('id="loginform"') !== -1
}
