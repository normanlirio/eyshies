/**
 * articleCache.ts
 * Shared helpers for reading/writing the local article cache file.
 * Used by:
 *   - tests/fetchArticleCache.spec.ts  (writes the cache)
 *   - PublicationPage.getAllArticlesForComparison()  (reads the cache)
 */

import { ArticleAPIItem } from '../helpers/types/article.types'
import { envConfig } from '../config/environment.config'
import * as fs from 'fs'
import * as path from 'path'

export const ARTICLE_CACHE_DIR       = path.resolve('src/data/generated')
export const ARTICLE_CACHE_MAX_AGE_H = 24  // hours before cache is considered stale

/**
 * Cache file path is keyed by profileId so multiple profiles (emerald, asce, …)
 * coexist without overwriting each other.
 */
export function articleCacheFile(profileId: string): string {
  const safeProfile = profileId.toLowerCase().replace(/[^a-z0-9_-]/g, '_') || 'default'
  return path.join(ARTICLE_CACHE_DIR, `article-cache-${safeProfile}.json`)
}

export interface ArticleCache {
  generatedAt:   string
  profileId:     string
  totalArticles: number
  byStatus:      Record<string, number>
  articles:      ArticleAPIItem[]
}

/**
 * Load the article cache from disk for the current profile.
 * Returns null if the file doesn't exist, can't be parsed, or is older than ARTICLE_CACHE_MAX_AGE_H.
 */
export function loadArticleCache(): ArticleCache | null {
  const profileId = envConfig.getConfig().api.profileId
  const cacheFile = articleCacheFile(profileId)
  try {
    if (!fs.existsSync(cacheFile)) return null
    const cache: ArticleCache = JSON.parse(fs.readFileSync(cacheFile, 'utf-8'))
    const ageMs = Date.now() - new Date(cache.generatedAt).getTime()
    const ageH  = ageMs / (1000 * 60 * 60)
    if (ageH > ARTICLE_CACHE_MAX_AGE_H) {
      console.log(`Article cache is ${ageH.toFixed(1)}h old (max ${ARTICLE_CACHE_MAX_AGE_H}h) — stale, ignoring`)
      return null
    }
    console.log(`📦 Article cache hit: ${cache.totalArticles} articles for "${cache.profileId}" (${ageH.toFixed(1)}h old)`)
    return cache
  } catch {
    return null
  }
}

/**
 * Save articles to the cache file for the current profile.
 */
export function saveArticleCache(articles: ArticleAPIItem[]): void {
  const config = envConfig.getConfig()
  const cacheFile = articleCacheFile(config.api.profileId)
  const byStatus = articles.reduce<Record<string, number>>((acc, a) => {
    const s = a.articleStatus ?? 'Unknown'
    acc[s] = (acc[s] ?? 0) + 1
    return acc
  }, {})

  const cache: ArticleCache = {
    generatedAt:   new Date().toISOString(),
    profileId:     config.api.profileId,
    totalArticles: articles.length,
    byStatus,
    articles,
  }

  const dir = path.dirname(cacheFile)
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(cacheFile, JSON.stringify(cache, null, 2))
  console.log(`💾 Article cache saved → ${cacheFile}  (${articles.length} articles)`)
}
