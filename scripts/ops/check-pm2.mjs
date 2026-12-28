#!/usr/bin/env node
// @ts-check
/**
 * pm2 health check for cron. Pings a BetterStack heartbeat only when no pm2 app is errored
 * or crash-looping (restarted more than RESTART_THRESHOLD times since the previous run).
 * Intentionally stopped apps are ignored.
 *
 * Usage (crontab, every hour):  node scripts/ops/check-pm2.mjs <heartbeat-url>
 * Usage (deploy, right after `pm2 restart <app>`):  node scripts/ops/check-pm2.mjs --deployed <app>
 *   — so deploy restarts are not mistaken for a crash loop on a day with several deploys.
 * State (restart counts from the previous run) is kept in ~/.cache/check-pm2.json.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

const RESTART_THRESHOLD = 3
const STATE_FILE = join(homedir(), '.cache', 'check-pm2.json')
const PING_TIMEOUT_MS = 10_000

/**
 * @typedef {{ name: string, status: string, restarts: number }} AppState
 * @param {Record<string, number> | null} previous restart counts from the last run, or null on the first run
 * @param {AppState[]} apps current pm2 apps
 * @param {number} threshold max restarts allowed between runs
 * @returns {{ healthy: boolean, problems: string[], snapshot: Record<string, number> }}
 */
export function evaluatePm2(previous, apps, threshold) {
  /** @type {string[]} */
  const problems = []
  /** @type {Record<string, number>} */
  const snapshot = {}

  for (const { name, status, restarts } of apps) {
    snapshot[name] = restarts
    if (status === 'stopped') continue
    if (status === 'errored') {
      problems.push(`${name} is errored`)
      continue
    }
    const before = previous?.[name]
    // A lower count means pm2 delete + start reset it — a fresh start, not a loop.
    if (before !== undefined && restarts >= before && restarts - before > threshold) {
      problems.push(`${name} restarted ${restarts - before} times since last check`)
    }
  }
  return { healthy: problems.length === 0, problems, snapshot }
}

/**
 * A deploy's `pm2 restart` bumps the app's restart counter. Raise the stored count by exactly one so
 * that restart is not counted as a crash at the next check — while crashes before or after still are.
 * No snapshot yet (or an app not seen yet): unchanged, the next check only records.
 * @param {Record<string, number> | null} state
 * @param {string} app
 * @returns {Record<string, number> | null}
 */
export function excuseDeployRestart(state, app) {
  if (state === null || state[app] === undefined) return state
  return { ...state, [app]: state[app] + 1 }
}

/**
 * @param {string[]} argv arguments after the script path
 * @returns {{ mode: 'check', heartbeatUrl: string } | { mode: 'deployed', app: string } | { mode: 'usage' }}
 */
export function parseArgs(argv) {
  if (argv[0] === '--deployed') return argv[1] ? { mode: 'deployed', app: argv[1] } : { mode: 'usage' }
  return argv[0] ? { mode: 'check', heartbeatUrl: argv[0] } : { mode: 'usage' }
}

/** @returns {AppState[]} */
function readPm2Apps() {
  const raw = execFileSync('pm2', ['jlist'], { encoding: 'utf8' })
  /** @type {{ name: string, pm2_env: { status: string, restart_time: number } }[]} */
  const list = JSON.parse(raw)
  return list.map(p => ({ name: p.name, status: p.pm2_env.status, restarts: p.pm2_env.restart_time }))
}

/** @returns {Record<string, number> | null} */
function readState() {
  try {
    return JSON.parse(readFileSync(STATE_FILE, 'utf8'))
  } catch {
    return null
  }
}

/** @param {Record<string, number>} state */
function writeState(state) {
  mkdirSync(dirname(STATE_FILE), { recursive: true })
  writeFileSync(STATE_FILE, JSON.stringify(state))
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.mode === 'usage') {
    console.error('usage: check-pm2.mjs <heartbeat-url> | check-pm2.mjs --deployed <pm2-app>')
    process.exit(2)
  }
  if (args.mode === 'deployed') {
    const state = excuseDeployRestart(readState(), args.app)
    if (state !== null) writeState(state)
    return
  }

  const result = evaluatePm2(readState(), readPm2Apps(), RESTART_THRESHOLD)
  writeState(result.snapshot)

  if (!result.healthy) {
    console.error(`${new Date().toISOString()} pm2 unhealthy: ${result.problems.join('; ')}`)
    process.exit(1)
  }
  const res = await fetch(args.heartbeatUrl, { signal: AbortSignal.timeout(PING_TIMEOUT_MS) })
  if (!res.ok) {
    console.error(`heartbeat ping failed: ${res.status}`)
    process.exit(1)
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch(err => {
    console.error(err)
    process.exit(1)
  })
}
