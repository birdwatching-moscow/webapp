#!/usr/bin/env node
// @ts-check
/**
 * pm2 health check for cron. Pings a BetterStack heartbeat only when no pm2 app is errored
 * or crash-looping (restarted more than RESTART_THRESHOLD times since the previous run).
 * Intentionally stopped apps are ignored.
 *
 * Usage (crontab, every hour):  node scripts/ops/check-pm2.mjs <heartbeat-url>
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

async function main() {
  const heartbeatUrl = process.argv[2]
  if (!heartbeatUrl) {
    console.error('usage: check-pm2.mjs <heartbeat-url>')
    process.exit(2)
  }
  const result = evaluatePm2(readState(), readPm2Apps(), RESTART_THRESHOLD)
  mkdirSync(dirname(STATE_FILE), { recursive: true })
  writeFileSync(STATE_FILE, JSON.stringify(result.snapshot))

  if (!result.healthy) {
    console.error(`${new Date().toISOString()} pm2 unhealthy: ${result.problems.join('; ')}`)
    process.exit(1)
  }
  const res = await fetch(heartbeatUrl, { signal: AbortSignal.timeout(PING_TIMEOUT_MS) })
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
