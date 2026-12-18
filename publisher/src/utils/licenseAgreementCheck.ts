/**
 * licenseAgreementCheck.ts — COL-1480 / COL-1474  (field-based, Option 3)
 *
 * Verifies the licence a user would download from the article list matches the licence selected on
 * the article. Post-Option-3 the article-search response carries the download-resolved agreement as
 * TWO fields of the SAME `usr_PublishingOptionAgreements` row:
 *   - `licensePublisherOptionKey`  → the agreement's PublisherOptionKey
 *   - `licenseAgreementPageId`     → the agreement's AgreementPageID, as "<pageId>-<agreement-name>"
 * These can never disagree within an article (same row), so the check is ONE identity assertion —
 * "the resolved agreement row is the expected agreement row" — compared on BOTH the key and the
 * agreement name, because neither is unique alone (per Matej: some publishers reuse one key across
 * many OA agreements; Thieme points several keys at one placeholder page).
 *
 * The EXPECTED side comes from Romy's per-publisher mapping (article-list display label →
 * cPublisher Option Key + the corresponding agreement/template name). It must NOT be derived from
 * `usr_JournalLicense.PublishingOptionAgreementID` — that column is exactly what's under test.
 */

import * as fs from 'fs'
import * as path from 'path'
import * as XLSX from 'xlsx'

/** Expected agreement for an article-list display label: the cPublisher Option Key (Romy col 4)
 *  and the corresponding agreement/template name (Romy col 2). */
export interface ExpectedAgreement {
  key: string
  agreement: string
}

/** Display label (Romy col 1) → expected agreement, per publisher. Thieme from Romy's COL-1480 map. */
export const LICENSE_AGREEMENT_BY_PUBLISHER: Record<string, Record<string, ExpectedAgreement>> = {
  thieme: {
    'CC-BY 4.0': { key: 'Author_CC BY', agreement: 'Author License to Publish Agreement CC BY' },
    'CC BY NC-ND 4.0': { key: 'Author_CC BY-NC-ND', agreement: 'Author License to Publish Agreement CC BY-NC-ND' },
    'License Agreement': { key: 'Author_Subscription', agreement: 'Author License Agreement' },
    'Employer License': { key: 'Employer_Subscription', agreement: 'Employer License Agreement' },
    'CC BY - Employer': { key: 'Employer_CC BY', agreement: 'Employer License to Publish Agreement CC BY' },
    'CC BY-NC-ND - Employer': { key: 'Employer_CC BY-NC-ND', agreement: 'Employer License to Publish Agreement CC BY-NC-ND' },
    'CC BY 4.0 - Crown': { key: 'UK_Crown_CC BY', agreement: 'UK Crown License to Publish Agreement CC-BY' },
    'UK Crown License Agreement': { key: 'UK_Crown_Subscription', agreement: 'UK Crown License Agreement' },
    'CC BY 4.0 Us Fed Gov': { key: 'US_Fed_CC BY', agreement: 'US Fed Gov License to Publish Agreement CC-BY' },
    'US Fed Gov License Agreement': { key: 'US_Fed_Subscription', agreement: 'US Fed Gov License Agreement' },
    'CC BY 4.0 Society': { key: 'Society_CC BY', agreement: 'Society-License to Publish Agreement-CC-BY' },
    'Society License': { key: 'Society_Non-OA', agreement: 'Society License Agreement' },
  },
}

/**
 * Known, still-unfixed data misconfigs to allowlist so the AA gate (@AA-130) fails only on NEW
 * regressions, not on data fixes already in flight. Keyed by ENVIRONMENT — preprod and prod are both
 * publisher "thieme" but hold different data. Entries are safe as a superset: a fixed article simply
 * stops appearing (no effect); remove entries once the underlying data is corrected.
 *   - prod EJPSR-2026-04-0884-CR.R1: US-Fed journal-licence row → wrong agreement (Romy fix + PDF regen pending)
 *   - preprod: five CC-BY articles resolving to Author_Subscription (same misconfig class)
 */
export const KNOWN_PENDING_MISCONFIGS: Record<string, string[]> = {
  preprod: ['IJA-2026-0070', 'IJA-2026-0076', 'IJA-2026-0064', 'IJSM-06-2025-11350-re.R4', 'IJSM-03-2026-11886-tt.R1'],
  prod: ['EJPSR-2026-04-0884-CR.R1'],
}

/** The article-search fields this audit reads (structural subset of ArticleAPIItem). */
export interface LicenseArticle {
  manuscriptId: string
  license: string | null
  isLicenseSigned?: boolean
  isLicenseSigningSuppressed?: boolean
  licensePublisherOptionKey?: string | null
  licenseAgreementPageId?: string | null
  licensePdf?: string | null
}

/** Keys compare on trimmed lowercase (they carry meaningful underscores, so no hyphen folding). */
const normalizeKey = (s: string): string => s.trim().toLowerCase()

/** Agreement/label names compare with case, hyphen/space, and British/American "licence"↔"license"
 *  spelling folded — Romy's table spells it "License" while some page ids use "Licence", and that
 *  spelling variant alone (with a matching key) is the same agreement, not a mismatch. */
function normalizeName(s: string): string {
  return s.toLowerCase().replace(/[-]+/g, ' ').replace(/licence/g, 'license').replace(/\s+/g, ' ').trim()
}

const _normalizedMaps: Record<string, Record<string, ExpectedAgreement>> = {}
function normalizedMap(publisher: string): Record<string, ExpectedAgreement> {
  if (!_normalizedMaps[publisher]) {
    const out: Record<string, ExpectedAgreement> = {}
    for (const [label, exp] of Object.entries(LICENSE_AGREEMENT_BY_PUBLISHER[publisher] ?? {})) out[normalizeName(label)] = exp
    _normalizedMaps[publisher] = out
  }
  return _normalizedMaps[publisher]
}

/** Expected agreement for a display label on a publisher (undefined = not mapped → skip/unmapped). */
export function expectedAgreement(publisher: string, displayName: string | null | undefined): ExpectedAgreement | undefined {
  if (!displayName) return undefined
  return normalizedMap(publisher)[normalizeName(displayName)]
}

/** Strip the leading "<pageId>-" off `licenseAgreementPageId`, leaving the agreement-name slug
 *  ("66-Author-License-Agreement" → "Author-License-Agreement"). normalizeName folds the hyphens. */
export function agreementNameFromPage(page: string | null | undefined): string {
  if (!page) return ''
  return page.replace(/^\s*\d+\s*-\s*/, '').trim()
}

/** Raw `licenseAgreementPageId` values are capped at 50 chars in the data, which can chop the end
 *  off a long agreement name ("…CC-BY-NC-ND" → "…CC-BY-NC-"). So when the raw value sits at the cap,
 *  treat it as possibly truncated and match the expected name by PREFIX. This can't pass a genuinely
 *  different agreement: the caller only reaches here with a matching option key, and (for Thieme) no
 *  two same-key agreements share a 50-char name prefix. Non-truncated values still match exactly. */
const PAGE_ID_MAX_LEN = 50
export function agreementMatches(resolvedName: string, expectedName: string, rawPageId: string): boolean {
  const r = normalizeName(resolvedName)
  const e = normalizeName(expectedName)
  if (r === e) return true
  return rawPageId.length >= PAGE_ID_MAX_LEN && r.length > 0 && e.startsWith(r)
}

/** Resolve the publisher key for the current env (profileId, falling back to the host). */
export function publisherKey(profileId: string | undefined, baseUrl: string): string {
  const p = (profileId || '').toLowerCase()
  if (p && LICENSE_AGREEMENT_BY_PUBLISHER[p]) return p
  const host = (() => { try { return new URL(baseUrl).host.toLowerCase() } catch { return baseUrl.toLowerCase() } })()
  return Object.keys(LICENSE_AGREEMENT_BY_PUBLISHER).find(k => host.includes(k)) ?? p
}

/** Do we have a mapping for this publisher? (If not, the check can only report resolved values.) */
export function hasPublisherMap(publisher: string): boolean {
  return !!LICENSE_AGREEMENT_BY_PUBLISHER[publisher]
}

export type LicensePairStatus = 'match' | 'mismatch' | 'unmapped' | 'null-resolved'

export interface LicensePairRow {
  manuscriptId: string
  displayName: string          // article-list label
  expectedKey: string
  expectedAgreement: string
  resolvedKey: string
  resolvedPage: string         // raw licenseAgreementPageId ("<id>-<name>")
  resolvedAgreement: string    // name slug parsed off the page
  keyMatch: boolean
  agreementMatch: boolean
  hasStoredPdf: boolean        // licensePdf set → a mismatch also needs the stored file regenerated
  status: LicensePairStatus
  note: string
}

/**
 * Audit each licence-signed article's resolved (key, agreement) pair against the expected pair.
 * ONE identity assertion, compared on both columns. Gate: only `isLicenseSigned &&
 * !isLicenseSigningSuppressed` articles have a resolvable download. Nulls are REPORTED, not skipped
 * — a null means the download resolves to nothing, including a missing template page (broken
 * download). Pure over plain article objects so the AA test and the tools spec can share it.
 */
export function auditLicensePairs(articles: LicenseArticle[], publisher: string): LicensePairRow[] {
  const rows: LicensePairRow[] = []
  for (const a of articles) {
    if (!a.isLicenseSigned || a.isLicenseSigningSuppressed) continue
    if (!a.license) continue

    const expected = expectedAgreement(publisher, a.license)
    const resolvedAgreement = agreementNameFromPage(a.licenseAgreementPageId)
    const row: LicensePairRow = {
      manuscriptId: a.manuscriptId,
      displayName: a.license,
      expectedKey: expected?.key ?? '',
      expectedAgreement: expected?.agreement ?? '',
      resolvedKey: a.licensePublisherOptionKey ?? '',
      resolvedPage: a.licenseAgreementPageId ?? '',
      resolvedAgreement,
      keyMatch: false,
      agreementMatch: false,
      hasStoredPdf: !!(a.licensePdf && String(a.licensePdf).trim()),
      status: 'unmapped',
      note: '',
    }

    if (!expected) { rows.push(row); continue }

    if (a.licensePublisherOptionKey == null || a.licenseAgreementPageId == null) {
      row.status = 'null-resolved'
      row.note = 'download resolves to nothing (broken — likely a missing template page)'
      rows.push(row)
      continue
    }

    row.keyMatch = normalizeKey(row.resolvedKey) === normalizeKey(expected.key)
    row.agreementMatch = agreementMatches(resolvedAgreement, expected.agreement, a.licenseAgreementPageId ?? '')
    row.status = row.keyMatch && row.agreementMatch ? 'match' : 'mismatch'
    if (row.status === 'mismatch') {
      const diffs = [!row.keyMatch && 'key', !row.agreementMatch && 'agreement'].filter(Boolean).join(' + ')
      row.note = `${diffs} differ${row.hasStoredPdf ? '; stored PDF → needs regeneration (data fix alone will not correct the file)' : ''}`
    }
    rows.push(row)
  }
  return rows
}

/** Excel: Summary + Mismatches (problems first) + Details. */
export function writeLicensePairWorkbook(
  rows: LicensePairRow[],
  meta: { env: string; publisher: string; timestamp: string },
  filePath: string,
): void {
  const rank: Record<LicensePairStatus, number> = { mismatch: 0, 'null-resolved': 1, unmapped: 2, match: 3 }
  const details = [...rows].sort((a, b) => rank[a.status] - rank[b.status]).map(r => ({
    'Manuscript ID': r.manuscriptId,
    'Display name (card)': r.displayName,
    'Expected key': r.expectedKey,
    'Expected agreement': r.expectedAgreement,
    'Resolved key': r.resolvedKey,
    'Resolved agreement': r.resolvedAgreement,
    'Resolved page id': r.resolvedPage,
    'Key match': r.keyMatch,
    'Agreement match': r.agreementMatch,
    'Stored PDF': r.hasStoredPdf,
    'Status': r.status,
    'Note': r.note,
  }))
  const mismatches = rows.filter(r => r.status === 'mismatch').map(r => ({
    'Manuscript ID': r.manuscriptId,
    'Display name (card)': r.displayName,
    'Expected': `${r.expectedKey} / ${r.expectedAgreement}`,
    'Resolved': `${r.resolvedKey} / ${r.resolvedAgreement}`,
    'Stored PDF (needs regen)': r.hasStoredPdf,
    'Note': r.note,
  }))
  const n = (s: LicensePairStatus) => rows.filter(r => r.status === s).length
  const summary = [
    { Field: 'Environment', Value: meta.env },
    { Field: 'Publisher', Value: meta.publisher },
    { Field: 'Generated', Value: meta.timestamp },
    { Field: 'Signed articles checked', Value: rows.length },
    { Field: 'Match', Value: n('match') },
    { Field: 'Mismatch', Value: n('mismatch') },
    { Field: 'Null-resolved (broken)', Value: n('null-resolved') },
    { Field: 'Unmapped', Value: n('unmapped') },
  ]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), 'Summary')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(mismatches.length ? mismatches : [{ Note: 'No mismatches found' }]), 'Mismatches')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(details), 'Details')
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  XLSX.writeFile(wb, filePath)
}
