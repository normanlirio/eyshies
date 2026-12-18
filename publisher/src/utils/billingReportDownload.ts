/**
 * billingReportDownload.ts  (tools — NOT in the CI matrix)  — COL-433
 *
 * COL-433: the Billing/Backlog report export from CH intermittently downloads as a
 * corrupt/incomplete file that Excel rejects ("file format or file extension is not
 * valid"); it only opens after a few retries. Expected: it should always open.
 *
 * This module supports two things:
 *   • PIPELINE mode  — retry until a valid file is obtained, save it for the data audit.
 *   • MONITOR mode   — download the export N times (single-shot, no retry masking),
 *                      measure the first-try corruption RATE, and capture each bad file
 *                      as evidence. This is the real COL-433 regression signal
 *                      (Expected corruption rate = 0).
 *
 * Integrity = ZIP/OOXML magic (`PK\x03\x04`) + parseable by xlsx + has the target sheet
 * with rows. A validated file is saved to src/data/files/billing/Billing Report.xlsx;
 * a corrupt download is NEVER saved (can't clobber a good report).
 */

import type { Page } from '@playwright/test'
import * as fs from 'fs'
import * as path from 'path'
import * as XLSX from 'xlsx'
import { dataFilesDir } from './paths'
import { Logger } from './logger'

const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(2)

/** Export endpoint paths (cookie-authed, same host as the app). */
export const EXPORT_PATHS = {
  billing: '/dynamic.aspx?data=thiemebilling&action=exportexcel&exceloutput=Billing%20Report&tables=',
  // backlog: URL unknown — pending from the dev (ticket mentions the backlog report too).
} as const

export interface IntegrityResult {
  ok: boolean
  reason: string
  bytes: number
  rows?: number
}

/** Is this buffer a complete, valid report .xlsx? */
export function checkReportBuffer(buf: Buffer, sheet = 'billing'): IntegrityResult {
  const bytes = buf.length
  if (bytes < 1024) return { ok: false, reason: `too small (${bytes}B) — partial/empty download`, bytes }
  if (!(buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04)) {
    const head = buf.subarray(0, 16).toString('latin1').replace(/[^\x20-\x7e]/g, '.')
    return { ok: false, reason: `not OOXML (header "${head}") — likely an HTML error page`, bytes }
  }
  try {
    const wb = XLSX.read(buf, { type: 'buffer' })
    if (!wb.SheetNames.includes(sheet)) {
      return { ok: false, reason: `missing "${sheet}" sheet (has: ${wb.SheetNames.join(', ')})`, bytes }
    }
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheet], { defval: null, blankrows: false })
    if (rows.length === 0) return { ok: false, reason: `"${sheet}" sheet has no rows`, bytes }
    return { ok: true, reason: 'valid', bytes, rows: rows.length }
  } catch (e: any) {
    return { ok: false, reason: `unparseable xlsx: ${String(e?.message || e).slice(0, 80)}`, bytes }
  }
}

export interface DownloadFailure {
  index: number
  reason: string
  bytes: number
  status: number
  contentType: string
  evidencePath?: string
}

export interface DownloadOutcome {
  ok: boolean
  mode: 'pipeline' | 'monitor'
  savedPath?: string
  rows?: number
  lastReason: string
  attempts?: number       // pipeline: attempts to first valid file (>1 = COL-433 reproduced)
  samples?: number        // monitor: number of independent downloads
  corruptCount?: number   // monitor: how many of those were corrupt (target 0)
  failures?: DownloadFailure[]
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function fetchOnce(page: Page, url: string): Promise<{ buf: Buffer; status: number; contentType: string }> {
  const res = await page.request.get(url, { timeout: 180000 })
  return {
    buf: Buffer.from(await res.body()),
    status: res.status(),
    contentType: res.headers()['content-type'] ?? '',
  }
}

export interface DownloadOpts {
  maxAttempts?: number   // pipeline retry cap
  samples?: number       // >1 ⇒ monitor mode
  destDir?: string       // where the valid report is saved
  fileName?: string
  evidenceDir?: string   // where corrupt samples are written
  sheet?: string
}

/**
 * PIPELINE (samples ≤ 1): retry up to maxAttempts to obtain a valid file; save it.
 * MONITOR (samples > 1): N single-shot downloads; measure corruption rate; save the
 * first valid one; write each corrupt download to evidenceDir for diagnosis.
 */
export async function downloadReport(page: Page, origin: string, exportPath: string, opts: DownloadOpts = {}): Promise<DownloadOutcome> {
  const maxAttempts = opts.maxAttempts ?? 5
  const samples = Math.max(1, opts.samples ?? 1)
  const destDir = opts.destDir ?? dataFilesDir('billing')
  const fileName = opts.fileName ?? 'Billing Report.xlsx'
  const sheet = opts.sheet ?? 'billing'
  const url = `${origin}${exportPath}`
  fs.mkdirSync(destDir, { recursive: true })

  const save = (buf: Buffer): string => {
    const dest = path.join(destDir, fileName)
    fs.writeFileSync(dest, buf) // only ever called with a validated buffer
    return dest
  }

  // ── MONITOR ──────────────────────────────────────────────────────────
  if (samples > 1) {
    if (opts.evidenceDir) fs.mkdirSync(opts.evidenceDir, { recursive: true })
    const failures: DownloadFailure[] = []
    let savedPath: string | undefined
    let rows: number | undefined
    let lastReason = ''
    for (let i = 1; i <= samples; i++) {
      let status = 0, contentType = '', integrity: IntegrityResult = { ok: false, reason: 'no response', bytes: 0 }
      let buf: Buffer | undefined
      try {
        const res = await fetchOnce(page, url)
        buf = res.buf; status = res.status; contentType = res.contentType
        integrity = status === 200 ? checkReportBuffer(buf, sheet) : { ok: false, reason: `HTTP ${status}`, bytes: buf.length }
      } catch (e: any) {
        integrity = { ok: false, reason: `request error: ${String(e?.message || e).slice(0, 80)}`, bytes: 0 }
      }
      lastReason = integrity.reason
      if (integrity.ok && buf) {
        if (!savedPath) { savedPath = save(buf); rows = integrity.rows }
      } else {
        let evidencePath: string | undefined
        if (opts.evidenceDir && buf && buf.length) {
          evidencePath = path.join(opts.evidenceDir, `corrupt-${i}.bin`)
          fs.writeFileSync(evidencePath, buf)
        }
        failures.push({ index: i, reason: integrity.reason, bytes: integrity.bytes, status, contentType, evidencePath })
      }
      Logger.info(`📥 Billing report download sample ${i}/${samples}: ${integrity.ok ? `valid file (${mb(integrity.bytes)}MB, ${integrity.rows ?? '?'} rows)` : `CORRUPT — ${integrity.reason} (HTTP ${status} ${contentType})`}`)
      if (i < samples) await delay(1500)
    }
    return { ok: !!savedPath, mode: 'monitor', savedPath, rows, samples, corruptCount: failures.length, failures, lastReason }
  }

  // ── PIPELINE ─────────────────────────────────────────────────────────
  let lastReason = ''
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let integrity: IntegrityResult
    let buf: Buffer | undefined
    try {
      const res = await fetchOnce(page, url)
      buf = res.buf
      integrity = res.status === 200 ? checkReportBuffer(buf, sheet) : { ok: false, reason: `HTTP ${res.status}`, bytes: buf.length }
    } catch (e: any) {
      integrity = { ok: false, reason: `request error: ${String(e?.message || e).slice(0, 80)}`, bytes: 0 }
    }
    lastReason = integrity.reason
    Logger.info(`📥 Downloading billing report — attempt ${attempt}/${maxAttempts}: ${integrity.ok ? `got a valid file (${mb(integrity.bytes)}MB, ${integrity.rows ?? '?'} rows)` : `incomplete/invalid (${integrity.reason}) — retrying`}`)
    if (integrity.ok && buf) {
      return { ok: true, mode: 'pipeline', savedPath: save(buf), rows: integrity.rows, attempts: attempt, lastReason }
    }
    if (attempt < maxAttempts) await delay(2 ** attempt * 500)
  }
  return { ok: false, mode: 'pipeline', attempts: maxAttempts, lastReason }
}

/** Convenience wrapper for the billing report specifically. */
export function downloadBillingReport(page: Page, origin: string, opts: DownloadOpts = {}): Promise<DownloadOutcome> {
  return downloadReport(page, origin, EXPORT_PATHS.billing, opts)
}

// ─────────────────────────────────────────────────────────────────────────
// COL-640 — real in-browser download path (cross-browser + multi-user).
//
// downloadReport() above issues a Node-side page.request.get — identical across
// engines, so it can't tell Chrome from Firefox. The functions below drive the
// BROWSER'S OWN download mechanism (anchor click → 'download' event), so each
// engine (Chrome / Edge / Firefox / Safari-WebKit) genuinely exercises its own
// download path — which is what Thieme complained about. Integrity is judged by
// the same checkReportBuffer() (OOXML magic + xlsx parse + sheet + rows) = the
// "would Excel open it without the corrupt-file popup" proxy.
// ─────────────────────────────────────────────────────────────────────────

/** Trigger the export via an in-page anchor click and return the downloaded bytes. */
export async function downloadReportInBrowser(page: Page, url: string, timeoutMs = 180000): Promise<Buffer> {
  await page.waitForLoadState('domcontentloaded').catch(() => {})
  const downloadPromise = page.waitForEvent('download', { timeout: timeoutMs })
  await page.evaluate((u: string) => {
    const doc = (globalThis as any).document
    const a = doc.createElement('a')
    a.href = u
    a.download = ''
    ;(doc.body || doc.documentElement).appendChild(a) // Firefox: body may not be ready yet
    a.click()
  }, url)
  const download = await downloadPromise
  const fp = await download.path()
  if (!fp) throw new Error('download produced no file path')
  return fs.readFileSync(fp)
}

export interface BrowserMonitorResult {
  label: string
  samples: number
  corruptCount: number
  rows?: number
  firstValidBytes?: number
  failures: DownloadFailure[]
}

/**
 * Download the report N times through the browser's own path on an already-logged-in
 * page, and measure the first-try corruption rate (target 0). Corrupt samples are
 * written to evidenceDir. `page` must already hold an authenticated session.
 */
export async function monitorReportInBrowser(
  page: Page,
  url: string,
  opts: { label: string; samples?: number; sheet?: string; evidenceDir?: string },
): Promise<BrowserMonitorResult> {
  const samples = Math.max(1, opts.samples ?? 5)
  const sheet = opts.sheet ?? 'billing'
  const failures: DownloadFailure[] = []
  let rows: number | undefined
  let firstValidBytes: number | undefined
  if (opts.evidenceDir) fs.mkdirSync(opts.evidenceDir, { recursive: true })

  for (let i = 1; i <= samples; i++) {
    let integrity: IntegrityResult = { ok: false, reason: 'no response', bytes: 0 }
    let buf: Buffer | undefined
    try {
      buf = await downloadReportInBrowser(page, url)
      integrity = checkReportBuffer(buf, sheet)
    } catch (e: any) {
      integrity = { ok: false, reason: `download error: ${String(e?.message || e).slice(0, 80)}`, bytes: buf?.length ?? 0 }
    }
    if (integrity.ok) {
      if (firstValidBytes === undefined) { firstValidBytes = integrity.bytes; rows = integrity.rows }
    } else {
      let evidencePath: string | undefined
      if (opts.evidenceDir && buf && buf.length) {
        evidencePath = path.join(opts.evidenceDir, `${opts.label}-corrupt-${i}.bin`)
        fs.writeFileSync(evidencePath, buf)
      }
      failures.push({ index: i, reason: integrity.reason, bytes: integrity.bytes, status: 0, contentType: '', evidencePath })
    }
    Logger.info(`📥 [${opts.label}] sample ${i}/${samples}: ${integrity.ok ? `valid (${mb(integrity.bytes)}MB, ${integrity.rows ?? '?'} rows)` : `CORRUPT — ${integrity.reason}`}`)
    if (i < samples) await delay(1000)
  }
  return { label: opts.label, samples, corruptCount: failures.length, rows, firstValidBytes, failures }
}
