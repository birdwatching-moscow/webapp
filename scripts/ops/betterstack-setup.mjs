#!/usr/bin/env node
// @ts-check
/**
 * Creates the BetterStack Uptime monitors and heartbeats described in dev/infrastructure.md
 * («Monitoring and alerts»). Idempotent: anything that already exists with the same name is skipped,
 * so it is safe to run again. It never edits or deletes existing monitors.
 *
 * Run from your machine (not committed anywhere):
 *   BETTERSTACK_API_TOKEN=… PROD_URL=https://birdwatching.moscow STAGING_URL=https://… \
 *   STAGING_BASIC_USER=… STAGING_BASIC_PASS=… \
 *   PROD_HOME_KEYWORD='…' PROD_WALKS_KEYWORD='…' STAGING_HOME_KEYWORD='…' \
 *   node scripts/ops/betterstack-setup.mjs [--dry-run]
 *
 * Keywords: a phrase from the page BODY (not the header — «Прогулки» is in the nav on every page).
 * Prints the heartbeat ping URLs to put into the crontab lines.
 */
import { pathToFileURL } from 'node:url'

const API = 'https://incidents.betterstack.com/api/v4'
const MINUTE = 60
const HOUR = 3600
const DAY = 86400
const SSL_EXPIRATION_DAYS = 14
const DOMAIN_EXPIRATION_DAYS = 30
const CHECK_FREQUENCY_SECONDS = 180
const CONFIRMATION_PERIOD_SECONDS = 120
const RECOVERY_PERIOD_SECONDS = 180

const REQUIRED_ENV = [
  'PROD_URL', 'STAGING_URL', 'STAGING_BASIC_USER', 'STAGING_BASIC_PASS',
  'PROD_HOME_KEYWORD', 'PROD_WALKS_KEYWORD', 'STAGING_HOME_KEYWORD',
]

/**
 * @typedef {Record<string, unknown> & { pronounceable_name: string, url: string }} MonitorSpec
 * @typedef {{ name: string, period: number, grace: number }} HeartbeatSpec
 * @typedef {{ attributes: { name?: string, pronounceable_name?: string, url?: string } }} ApiItem
 * @param {Record<string, string | undefined>} env
 * @returns {{ monitors: MonitorSpec[], heartbeats: HeartbeatSpec[] }}
 */
export function buildDesired(env) {
  const missing = REQUIRED_ENV.filter(k => !env[k])
  if (missing.length > 0) throw new Error(`Missing environment variables: ${missing.join(', ')}`)

  const prod = String(env.PROD_URL).replace(/\/$/, '')
  const staging = String(env.STAGING_URL).replace(/\/$/, '')
  const keywordMonitor = {
    monitor_type: 'keyword',
    check_frequency: CHECK_FREQUENCY_SECONDS,
    confirmation_period: CONFIRMATION_PERIOD_SECONDS,
    recovery_period: RECOVERY_PERIOD_SECONDS,
    ssl_expiration: SSL_EXPIRATION_DAYS,
    email: true,
  }

  return {
    monitors: [
      { ...keywordMonitor, pronounceable_name: 'prod-site', url: `${prod}/`, required_keyword: env.PROD_HOME_KEYWORD, domain_expiration: DOMAIN_EXPIRATION_DAYS },
      { ...keywordMonitor, pronounceable_name: 'prod-walks', url: `${prod}/walks`, required_keyword: env.PROD_WALKS_KEYWORD },
      {
        ...keywordMonitor,
        pronounceable_name: 'staging-site',
        url: `${staging}/`,
        required_keyword: env.STAGING_HOME_KEYWORD,
        auth_username: env.STAGING_BASIC_USER,
        auth_password: env.STAGING_BASIC_PASS,
      },
    ],
    heartbeats: [
      { name: 'walk-reminders-staging', period: HOUR, grace: 15 * 60 },
      { name: 'walk-reminders-prod', period: HOUR, grace: 15 * 60 },
      { name: 'server-disk', period: HOUR, grace: 15 * 60 },
      { name: 'server-pm2', period: HOUR, grace: 15 * 60 },
      // check-resources.mjs runs every 5 min: ~15 min without a healthy sample alerts.
      { name: 'server-resources', period: 10 * MINUTE, grace: 5 * MINUTE },
      { name: 'db-backup-prod', period: DAY, grace: 2 * HOUR },
    ],
  }
}

/**
 * @param {{ monitors: MonitorSpec[], heartbeats: HeartbeatSpec[] }} desired
 * @param {{ monitors: ApiItem[], heartbeats: ApiItem[] }} existing
 */
export function planChanges(desired, existing) {
  const monitorNames = new Set(existing.monitors.map(m => m.attributes.pronounceable_name))
  const heartbeatNames = new Set(existing.heartbeats.map(h => h.attributes.name))
  return {
    createMonitors: desired.monitors.filter(m => !monitorNames.has(m.pronounceable_name)),
    createHeartbeats: desired.heartbeats.filter(h => !heartbeatNames.has(h.name)),
  }
}

/**
 * When the plan rejects some attributes (422 with `unauthorized_attributes`, e.g. SSL/domain
 * expiry on the free plan), returns the spec without them so it can be retried once.
 * @param {MonitorSpec} spec
 * @param {unknown} errorBody
 * @returns {{ spec: MonitorSpec, dropped: string[] } | null} null when retrying would not help
 */
export function withoutUnauthorizedAttributes(spec, errorBody) {
  const rejected = /** @type {{ unauthorized_attributes?: Record<string, string> } | null} */ (errorBody)?.unauthorized_attributes
  if (!rejected) return null
  const dropped = Object.keys(rejected).filter(key => key in spec)
  if (dropped.length === 0) return null
  const rest = Object.fromEntries(Object.entries(spec).filter(([key]) => !dropped.includes(key)))
  return { spec: /** @type {MonitorSpec} */ (rest), dropped }
}

class ApiError extends Error {
  /**
   * @param {string} message
   * @param {number} status
   * @param {unknown} body
   */
  constructor(message, status, body) {
    super(message)
    this.status = status
    this.body = body
  }
}

/**
 * @param {string} token
 * @param {MonitorSpec} spec
 */
async function createMonitor(token, spec) {
  try {
    await api(token, '/monitors', { method: 'POST', body: JSON.stringify(spec) })
  } catch (err) {
    const fallback = err instanceof ApiError ? withoutUnauthorizedAttributes(spec, err.body) : null
    if (!fallback) throw err
    console.warn(`  ! plan does not include ${fallback.dropped.join(', ')} — creating ${spec.pronounceable_name} without them`)
    await api(token, '/monitors', { method: 'POST', body: JSON.stringify(fallback.spec) })
  }
}

/**
 * @param {string} token
 * @param {string} path
 * @param {RequestInit} [init]
 */
async function api(token, path, init = {}) {
  const res = await fetch(path.startsWith('http') ? path : `${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers },
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(`${init.method ?? 'GET'} ${path} → ${res.status}: ${JSON.stringify(body)}`, res.status, body)
  return body
}

/**
 * @param {string} token
 * @param {string} path
 * @returns {Promise<ApiItem[]>}
 */
async function listAll(token, path) {
  /** @type {ApiItem[]} */
  const items = []
  /** @type {string | null} */
  let next = path
  while (next) {
    const page = await api(token, next)
    items.push(...(page.data ?? []))
    next = page.pagination?.next ?? null
  }
  return items
}

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const token = process.env.BETTERSTACK_API_TOKEN
  if (!token) throw new Error('Missing environment variable: BETTERSTACK_API_TOKEN')
  const desired = buildDesired(process.env)

  const existing = {
    monitors: await listAll(token, '/monitors'),
    heartbeats: await listAll(token, '/heartbeats'),
  }
  const plan = planChanges(desired, existing)

  for (const m of plan.createMonitors) {
    console.log(`${dryRun ? '[dry-run] would create' : 'creating'} monitor ${m.pronounceable_name} → ${m.url}`)
    if (!dryRun) await createMonitor(token, m)
  }
  for (const h of plan.createHeartbeats) {
    console.log(`${dryRun ? '[dry-run] would create' : 'creating'} heartbeat ${h.name}`)
    if (!dryRun) await api(token, '/heartbeats', { method: 'POST', body: JSON.stringify(h) })
  }

  if (!dryRun) {
    console.log('\nHeartbeat ping URLs (put them into the crontab lines):')
    for (const h of await listAll(token, '/heartbeats')) {
      if (desired.heartbeats.some(d => d.name === h.attributes.name)) {
        console.log(`  ${h.attributes.name}: ${h.attributes.url}`)
      }
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch(err => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  })
}
