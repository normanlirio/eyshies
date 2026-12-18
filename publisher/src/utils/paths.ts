import * as fs from 'fs'
import * as path from 'path'

/**
 * Absolute path to the `publisher/` project root, resolved from THIS file's location
 * rather than `process.cwd()`. This keeps output/data paths stable no matter how a
 * run is launched — the CLI (`cd publisher && npx playwright test`) has cwd = publisher,
 * but the VS Code Playwright extension runs with cwd = the repo root, which previously
 * caused a second `output/` tree to appear at the repo root. Anchoring to the file
 * location makes every audit write to `publisher/output/` in both cases.
 */
export function publisherRoot(): string {
  // This file lives at publisher/src/utils/paths.ts. Walk up to the dir that holds
  // playwright.config.ts (the publisher root), with a sensible fallback.
  let dir = __dirname
  for (let i = 0; i < 6; i++) {
    if (fs.existsSync(path.join(dir, 'playwright.config.ts'))) return dir
    const parent = path.dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return path.resolve(__dirname, '..', '..') // src/utils → publisher
}

/** A path under `publisher/output/…`, independent of the launch directory. */
export function outputDir(...segments: string[]): string {
  return path.join(publisherRoot(), 'output', ...segments)
}

/** A path under `publisher/src/data/files/…`, independent of the launch directory. */
export function dataFilesDir(...segments: string[]): string {
  return path.join(publisherRoot(), 'src', 'data', 'files', ...segments)
}
