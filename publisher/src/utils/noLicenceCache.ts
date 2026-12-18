import * as fs from 'fs'
import * as path from 'path'
import { dataFilesDir } from './paths'

// Manuscript IDs of articles found to offer no priced licence in Publish (a stable property, e.g.
// editorials/compilations with no APC). Persisted so later runs skip them upfront instead of
// re-impersonating + opening Publish. NOT for already-invoiced articles — those become valid again
// after a reset. Delete the file to clear the cache.
const CACHE_FILE = path.join(dataFilesDir(), 'no-licence-articles.json')

export function loadNoLicenceIds(): Set<string> {
  try {
    const arr = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf-8'))
    return new Set(Array.isArray(arr) ? arr.map(String) : [])
  } catch {
    return new Set()
  }
}

export function addNoLicenceId(manuscriptId: string): void {
  const ids = loadNoLicenceIds()
  if (ids.has(manuscriptId)) return
  ids.add(manuscriptId)
  try {
    fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true })
    fs.writeFileSync(CACHE_FILE, JSON.stringify([...ids], null, 2))
  } catch {
    /* best-effort cache write */
  }
}
