import { Logger } from './logger'

export interface ManualReset {
  manuscriptId: string
  publisher: string   // host of the publisher whose License Management holds the article
}

/**
 * Log a clear end-of-run summary of any articles that could NOT be auto-reset, so they're easy to
 * find and reset by hand (with their Manuscript IDs). Logs a success line when everything cleaned up.
 * Blank manuscript IDs are dropped (nothing to search by).
 */
export function logManualResetSummary(failed: ManualReset[]): void {
  const real = failed.filter(f => f.manuscriptId && f.manuscriptId.trim().length > 0)
  if (real.length === 0) {
    Logger.info('🧹 Cleanup complete — all touched articles reset; nothing to reset manually.')
    return
  }
  const lines = real.map(f => `   • ${f.manuscriptId}  (${f.publisher})`).join('\n')
  Logger.warn(`⚠️  MANUAL RESET NEEDED — ${real.length} article(s) could not be auto-reset:\n${lines}`)
}
