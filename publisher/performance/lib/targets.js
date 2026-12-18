import http from 'k6/http'
import { fail } from 'k6'
import { apiHeaders } from './auth.js'

const searchBody = (rows) => JSON.stringify({
  offset: 0,
  rows,
  searchQuery: '',
  sortField: 'Date',
  sortOrder: 'Descending',
  filter: {
    journalIds: [], submissionDateStart: null, submissionDateEnd: null,
    acceptanceDateStart: null, acceptanceDateEnd: null, publishedDateStart: null,
    publishedDateEnd: null, institutionalAgreementIds: [], affiliatedOrganizationIds: [],
    status: null,
  },
})

/** Publication + author ids, straight from the same API the Article List page uses. */
function fromArticleSearch(cfg, token, rows) {
  const url = `${cfg.apiBaseUrl}/core/articles/search?profileId=${cfg.profileId}&userId=${cfg.userId}`
  const res = http.post(url, searchBody(rows), { headers: apiHeaders(token), tags: { name: 'articles/search' } })
  if (res.status !== 200) fail(`articles/search returned ${res.status} — cannot build a target set`)

  const articles = res.json('articles') || []
  const publications = []
  const users = []
  for (const a of articles) {
    if (a.articleId && publications.indexOf(a.articleId) === -1) publications.push(a.articleId)
    if (a.authorId && users.indexOf(a.authorId) === -1) users.push(a.authorId)
  }
  return { publications, users, totalAvailable: res.json('articlesTotalCount') }
}

/** Profile ids as the People page actually links them ("Show profile" → /user/{id}). */
function fromResearchers(cfg, limit) {
  const res = http.get(`${cfg.baseUrl}researchers`, { tags: { name: 'researchers' } })
  if (res.status !== 200) return []

  const ids = []
  const matches = res.body.match(/\/user\/[0-9a-fA-F-]{36}/g) || []
  for (const m of matches) {
    const id = m.replace('/user/', '')
    if (ids.indexOf(id) === -1) ids.push(id)
    if (ids.length >= limit) break
  }
  return ids
}

export function collectTargets(cfg, token) {
  const { publications, users, totalAvailable } = fromArticleSearch(cfg, token, cfg.sampleSize)
  const researcherProfiles = fromResearchers(cfg, cfg.sampleSize)

  console.log(
    `Targets for ${cfg.envName}: ${publications.length} publication(s), ${users.length} author(s) ` +
    `(of ${totalAvailable} articles), ${researcherProfiles.length} People profile(s)`,
  )

  if (publications.length === 0) fail('No publication targets found — cannot measure')

  return { publications, users, researcherProfiles }
}
