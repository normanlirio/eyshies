import { Page } from '@playwright/test'
import { JournalManagerDetailPage } from '../pages/admin/JournalManagerDetailPage'
import { upsertExcelSheet, writeExcelFile } from './excelUtils'
import * as fs from 'fs'
import * as path from 'path'

/**
 * Shared Journal Manager mismatch-evidence capture.
 *
 * Called two ways, both with an ALREADY-LOGGED-IN page:
 *   - automatically at the end of journalManagerPriceAudit when the comparison finds
 *     `Not Equal` rows (reuses that run's open session — no second login), and
 *   - manually via journalManagerMismatchEvidence.spec.ts (incl. JM_EVIDENCE_SAMPLE dry runs).
 *
 * ⚠️ Enters EDIT MODE on production — strictly open + Cancel, never Save
 *    (JournalManagerDetailPage.cancelAll closes without persisting).
 */

const slug = (s: string) =>
  (s || 'na').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'na'

export interface EvidenceResult {
  captured: number
  targets: number
  mismatchRows: number
  reason?: string
}

interface Target {
  pkid: string
  productId: string
  journalName: string
  licenseName: string
}

export async function captureMismatchEvidence(
  page: Page,
  dir: string,
  runDate: Date,
  opts: { sample?: number } = {}
): Promise<EvidenceResult> {
  const comparisonPath = path.join(dir, 'comparison.json')
  const jmPath = path.join(dir, 'journalmanager-prices.json')
  if (!fs.existsSync(comparisonPath) || !fs.existsSync(jmPath)) {
    return { captured: 0, targets: 0, mismatchRows: 0, reason: 'comparison.json / journalmanager-prices.json not found' }
  }
  const comparison = JSON.parse(fs.readFileSync(comparisonPath, 'utf-8'))
  const jm = JSON.parse(fs.readFileSync(jmPath, 'utf-8'))

  // pkid → journal productId + license display name ("Published <licenseId> <embargo>").
  const byPkid = new Map<string, { productId: string; journalName: string; licenseName: string; priced: boolean }>()
  for (const j of jm.journals ?? []) {
    for (const l of j.licenses ?? []) {
      const embargoText = l.embargo > 0 ? `${l.embargo} month embargo` : 'No embargo'
      byPkid.set(String(l.journalLicenseId), {
        productId: j.issn,
        journalName: j.name,
        licenseName: `${l.version || 'Published'} ${l.licenseId} ${embargoText}`,
        priced: !!(l.prices && Object.keys(l.prices).length),
      })
    }
  }

  // Targets: sample mode (dry run) or the real mismatches, deduped by pkid.
  const targets: Target[] = []
  const seen = new Set<string>()
  const sample = opts.sample ?? 0
  if (sample > 0) {
    for (const [pkid, info] of byPkid) {
      if (info.priced && info.productId) {
        targets.push({ pkid, ...info })
        if (targets.length >= sample) break
      }
    }
  } else {
    for (const r of comparison.rows ?? []) {
      if (r.Status !== 'Not Equal' || seen.has(String(r.PKID))) continue
      seen.add(String(r.PKID))
      const info = byPkid.get(String(r.PKID))
      if (info) targets.push({ pkid: String(r.PKID), ...info })
    }
  }

  const captured: Record<string, string> = {}
  if (targets.length) {
    const detail = new JournalManagerDetailPage(page)
    const shotDir = path.join(dir, 'screenshots-jm')
    fs.mkdirSync(shotDir, { recursive: true })
    for (const t of targets) {
      if (!t.productId) continue
      try {
        await detail.openJournal(t.productId)
        if (!(await detail.openLicenseByName(t.licenseName))) {
          console.log(`  ⚠️  "${t.licenseName}" not found in ${t.journalName}`)
          continue
        }
        if (!(await detail.openActiveChargeModal(runDate))) {
          console.log(`  ⚠️  no charge tranche for ${t.licenseName} (${t.journalName})`)
          continue
        }
        const file = `${slug(t.journalName)}__${t.pkid}.png`
        await detail.captureEvidence(path.join(shotDir, file))
        captured[t.pkid] = `screenshots-jm/${file}`
        console.log(`  ✓ ${t.journalName} / ${t.licenseName}`)
      } catch (e) {
        console.log(`  ⚠️  ${t.journalName} (${t.pkid}): ${String(e).split('\n')[0]}`)
      } finally {
        await detail.cancelAll()
      }
    }
  }

  // "Mismatches" sheet: Not-Equal rows + both screenshots side by side.
  const mismatchRows = (comparison.rows ?? [])
    .filter((r: any) => r.Status === 'Not Equal')
    .map((r: any) => ({
      'JournalFinder Title': r['JournalFinder Title'],
      'Journal Manager Title': r['Journal Manager Title'],
      'eISSN': r.eISSN,
      'License': r.License,
      'Currency': r.Currency,
      'JournalFinder Price': r['JournalFinder Price'],
      'Journal Manager Price': r['Journal Manager Price'],
      'Difference (JM - JF)': r['Difference (JM - JF)'],
      'JournalFinder Screenshot': r.Screenshot,
      'JM Screenshot': captured[String(r.PKID)] ?? '',
      'PKID': r.PKID,
    }))

  if (mismatchRows.length) {
    const xlsxPath = path.join(dir, 'prices.xlsx')
    try {
      upsertExcelSheet(xlsxPath, 'Mismatches', mismatchRows)
    } catch (err: any) {
      if (String(err?.message || err).includes('EBUSY') || String(err?.code) === 'EBUSY') {
        writeExcelFile(mismatchRows, path.join(dir, 'mismatches.xlsx'), 'Mismatches')
        console.log('⚠️  prices.xlsx locked — wrote standalone mismatches.xlsx. Close Excel + re-run to merge.')
      } else throw err
    }
  }

  return { captured: Object.keys(captured).length, targets: targets.length, mismatchRows: mismatchRows.length }
}
