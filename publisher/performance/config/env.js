/**
 * Config comes in as -e flags from run.mjs, which resolves the <PREFIX>_* block
 * out of publisher/.env. k6 never reads the .env itself (open() resolves relative
 * to the entry script, which breaks as soon as scenarios sit at different depths).
 */

function required(key) {
  const value = __ENV[key]
  if (!value) throw new Error(`Missing required -e ${key}= (run via: node performance/run.mjs <scenario> --env=<name>)`)
  return value
}

function normalizeBaseUrl(raw) {
  const withoutQuery = raw.split('?')[0]
  return withoutQuery.endsWith('/') ? withoutQuery : `${withoutQuery}/`
}

const baseUrl = normalizeBaseUrl(required('BASE_URL'))

export const cfg = {
  envName: __ENV.ENV_NAME || 'unknown',
  baseUrl,
  origin: baseUrl.replace(/\/$/, ''),
  host: baseUrl.replace(/^https?:\/\//, '').replace(/\/.*$/, ''),
  apiBaseUrl: required('API_BASE_URL').replace(/\/$/, ''),
  profileId: required('API_PROFILE_ID'),
  userId: required('API_USER_ID'),
  username: required('APP_USERNAME'),
  password: required('APP_PASSWORD'),
  sampleSize: parseInt(__ENV.SAMPLE_SIZE || '20', 10),
  thinkTime: parseFloat(__ENV.THINK_TIME || '2'),
}

export const isProd = /(^|[^-])thieme\.chronoshub\.io|karger\.chronoshub\.io/.test(cfg.host) && !/dev-|staging-|preprod-|demo-/.test(cfg.host)
