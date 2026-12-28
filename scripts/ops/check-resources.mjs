#!/usr/bin/env node
// @ts-check
/**
 * Memory and CPU check for cron. Pings a BetterStack heartbeat only while available memory and
 * the 5-minute load average are within the thresholds; no ping → BetterStack alerts.
 * Run every 5 min against a 10-min heartbeat with 5-min grace, so only a problem lasting
 * ~15 min alerts (a deploy build's short spike does not).
 *
 * Usage (crontab):  node scripts/ops/check-resources.mjs <heartbeat-url> [min-available-%] [max-load-per-cpu]
 */
import { readFileSync } from 'node:fs'
import { availableParallelism, loadavg } from 'node:os'
import { pathToFileURL } from 'node:url'

export const DEFAULT_THRESHOLDS = { minAvailablePercent: 10, maxLoadPerCpu: 2 }
const PING_TIMEOUT_MS = 10_000
const PERCENT = 100
const LOAD_5_MIN_INDEX = 1

/**
 * @typedef {{ totalKb: number, availableKb: number }} Memory
 * @typedef {{ minAvailablePercent: number, maxLoadPerCpu: number }} Thresholds
 * @param {string} text contents of /proc/meminfo
 * @returns {Memory | null} null when MemTotal or MemAvailable is missing
 */
export function parseMeminfo(text) {
  /** @param {RegExp} pattern */
  const read = pattern => {
    const match = text.match(pattern)
    return match ? Number(match[1]) : null
  }
  const totalKb = read(/^MemTotal:\s+(\d+) kB/m)
  const availableKb = read(/^MemAvailable:\s+(\d+) kB/m)
  if (totalKb === null || availableKb === null || totalKb === 0) return null
  return { totalKb, availableKb }
}

/**
 * @param {{ memory: Memory | null, load5: number, cpus: number }} sample
 * @param {Thresholds} thresholds
 * @returns {{ healthy: boolean, problems: string[] }}
 */
export function evaluateResources({ memory, load5, cpus }, { minAvailablePercent, maxLoadPerCpu }) {
  /** @type {string[]} */
  const problems = []

  if (memory === null) {
    problems.push('cannot read MemAvailable from /proc/meminfo')
  } else {
    const availablePercent = (memory.availableKb / memory.totalKb) * PERCENT
    if (availablePercent < minAvailablePercent) {
      problems.push(`available memory ${Math.round(availablePercent)}% < ${minAvailablePercent}%`)
    }
  }

  const maxLoad = cpus * maxLoadPerCpu
  if (load5 > maxLoad) {
    problems.push(`load average ${load5.toFixed(2)} > ${maxLoad} (${cpus} CPUs × ${maxLoadPerCpu})`)
  }

  return { healthy: problems.length === 0, problems }
}

/** @returns {Memory | null} */
function readMemory() {
  try {
    return parseMeminfo(readFileSync('/proc/meminfo', 'utf8'))
  } catch {
    return null
  }
}

/**
 * @param {string | undefined} raw
 * @param {number} fallback
 */
function numberArg(raw, fallback) {
  if (raw === undefined) return fallback
  const value = Number(raw)
  if (!Number.isFinite(value) || value <= 0) throw new Error(`invalid threshold: ${raw}`)
  return value
}

async function main() {
  const [heartbeatUrl, minAvailable, maxLoad] = process.argv.slice(2)
  if (!heartbeatUrl) {
    console.error('usage: check-resources.mjs <heartbeat-url> [min-available-%] [max-load-per-cpu]')
    process.exit(2)
  }
  const thresholds = {
    minAvailablePercent: numberArg(minAvailable, DEFAULT_THRESHOLDS.minAvailablePercent),
    maxLoadPerCpu: numberArg(maxLoad, DEFAULT_THRESHOLDS.maxLoadPerCpu),
  }
  const result = evaluateResources(
    { memory: readMemory(), load5: loadavg()[LOAD_5_MIN_INDEX], cpus: availableParallelism() },
    thresholds,
  )
  if (!result.healthy) {
    console.error(`${new Date().toISOString()} resources unhealthy: ${result.problems.join('; ')}`)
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
