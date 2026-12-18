#!/usr/bin/env node
/**
 * Wrapper so the k6 scripts stay pure: resolves the <PREFIX>_* block out of
 * publisher/.env (same convention as the Playwright suite) and hands k6 the
 * values as -e flags. No dependencies.
 *
 *   node publisher/performance/run.mjs smoke --env=staging
 *   node publisher/performance/run.mjs pages-http --env=prod --sample=20 --repeats=3
 *   node publisher/performance/run.mjs journeys-browser --env=prod
 *
 * Scenario scripts live in publisher/tests/Performance/ (k6, not Playwright — they
 * do not match Playwright's *.spec.ts testMatch, so `npx playwright test` ignores them).
 */
import { spawn } from 'node:child_process'
import { readFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const publisherRoot = resolve(here, '..')
const envFile = join(publisherRoot, '.env')
const scenarioDir = join(publisherRoot, 'tests', 'Performance')

const PROD_HOSTS = [/^thieme\.chronoshub\.io$/, /^karger\.chronoshub\.io$/]
const KEYS = ['BASE_URL', 'API_BASE_URL', 'API_PROFILE_ID', 'API_USER_ID', 'APP_USERNAME', 'APP_PASSWORD']

function parseEnvFile(path) {
  if (!existsSync(path)) throw new Error(`Cannot find ${path}`)
  const out = {}
  for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq === -1) continue
    out[line.slice(0, eq).trim()] = line.slice(eq + 1).trim()
  }
  return out
}

function parseArgs(argv) {
  const scenario = argv.find((a) => !a.startsWith('-'))
  const flag = (name, fallback) => {
    const hit = argv.find((a) => a.startsWith(`--${name}=`))
    return hit ? hit.split('=').slice(1).join('=') : fallback
  }
  return {
    scenario,
    env: flag('env', 'staging'),
    sample: flag('sample', '20'),
    repeats: flag('repeats', '3'),
    thinkTime: flag('think', '2'),
    out: argv.includes('--json'),
    passthrough: argv.filter((a) => a.startsWith('--k6-')).map((a) => a.replace('--k6-', '--')),
  }
}

const args = parseArgs(process.argv.slice(2))
if (!args.scenario) {
  console.error('Usage: node publisher/performance/run.mjs <scenario> --env=<name> [--sample=N] [--repeats=N] [--json]')
  console.error('Scenarios: smoke | pages-http | journeys-browser')
  process.exit(1)
}

const scenarioPath = join(scenarioDir, `${args.scenario}.js`)
if (!existsSync(scenarioPath)) {
  console.error(`No such scenario: ${scenarioPath}`)
  process.exit(1)
}

const dotenv = parseEnvFile(envFile)
const prefix = args.env.toUpperCase()
const values = {}
for (const key of KEYS) {
  const value = dotenv[`${prefix}_${key}`]
  if (!value) {
    console.error(`Missing ${prefix}_${key} in publisher/.env — is "${args.env}" a valid environment?`)
    process.exit(1)
  }
  values[key] = value
}

const host = values.BASE_URL.replace(/^https?:\/\//, '').replace(/\/.*$/, '')
const isProd = PROD_HOSTS.some((re) => re.test(host))

// Guard rail, not a lock: measurement on prod is fine, concurrency is not.
if (isProd && args.scenario !== 'smoke') {
  console.log(`\n  PRODUCTION TARGET: ${host}`)
  console.log('  Single-VU measurement only. No ramp, stress or soak runs against prod.')
  console.log('  Read-only: the scripts never click Impersonate and never store personal data.\n')
}

const resultsDir = join(here, 'results')
mkdirSync(resultsDir, { recursive: true })
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
const summaryPath = join(resultsDir, `${args.scenario}-${args.env}-${stamp}.summary.json`)

const k6Args = [
  'run',
  '-e', `ENV_NAME=${args.env}`,
  ...KEYS.flatMap((key) => ['-e', `${key}=${values[key]}`]),
  '-e', `SAMPLE_SIZE=${args.sample}`,
  '-e', `THINK_TIME=${args.thinkTime}`,
  '-e', `REPEATS=${args.repeats}`,
  '--summary-export', summaryPath,
  ...args.passthrough,
]
if (args.out) k6Args.push('--out', `json=${join(resultsDir, `${args.scenario}-${args.env}-${stamp}.raw.json`)}`)
k6Args.push(scenarioPath)

console.log(`k6 run ${args.scenario} → ${args.env} (${host})`)
const child = spawn('k6', k6Args, { stdio: 'inherit', shell: process.platform === 'win32' })
child.on('exit', (code) => {
  if (code === 0) console.log(`\nSummary written to ${summaryPath}`)
  process.exit(code ?? 1)
})
child.on('error', (err) => {
  console.error(`Could not start k6: ${err.message}`)
  console.error('Is k6 installed and on PATH? (k6 version)')
  process.exit(1)
})
