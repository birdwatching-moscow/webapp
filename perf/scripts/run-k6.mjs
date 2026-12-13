// Runs a k6 scenario in Docker. Usage: node perf/scripts/run-k6.mjs <browse|checkout-rush> [smoke|load]
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { assertTarget, readConfig } from '../k6/lib/config.js'

/** Pinned: a new k6 major can change metrics or thresholds under us. */
export const K6_IMAGE = 'grafana/k6:2.4.0'

/** The app as seen from inside the container (Docker Desktop resolves it to the host). */
const DEFAULT_BASE_URL = 'http://host.docker.internal:3000'

/**
 * `docker run` arguments. `--mount` instead of `-v`: a Windows drive letter's colon breaks `-v src:dst`.
 * @param {{ script: string, perfDir: string, env: Record<string, string | undefined> }} options
 */
export function buildDockerArgs({ script, perfDir, env }) {
  const args = [
    'run', '--rm',
    '--add-host=host.docker.internal:host-gateway',
    '--mount', `type=bind,source=${join(perfDir, 'k6')},target=/perf/k6,readonly`,
    '--mount', `type=bind,source=${join(perfDir, '.data')},target=/perf/.data`,
  ]
  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined && value !== '') args.push('-e', `${key}=${value}`)
  }
  args.push(K6_IMAGE, 'run', `/perf/k6/${script}`)
  return args
}

const SCENARIOS = { browse: 'browse.js', 'checkout-rush': 'checkout-rush.js' }

/** DB check after a scenario (`pnpm …` args). It runs even when k6 fails: that is when its output matters most. */
export const VERIFY_STEP = { 'checkout-rush': ['exec', 'tsx', 'perf/scripts/verify-checkout.ts'] }

/** k6 failure wins (its summary says why); otherwise the DB check decides. No status means it did not run. */
export const combineExitCodes = (k6Status, verifyStatus) => (k6Status === null ? 1 : k6Status || verifyStatus || 0)

/** `PROFILE=ci pnpm perf:smoke`: the environment wins over the profile the npm script passes. */
export const resolveProfile = (argProfile, envProfile) => envProfile || argProfile || 'smoke'

/** A rush holds seats for 15 min: each run needs data no earlier run has used. */
function claimSeededRun(usersFile) {
  if (!existsSync(usersFile)) throw new Error('perf/.data/users.json not found: run pnpm perf:seed first')
  const run = JSON.parse(readFileSync(usersFile, 'utf8'))
  if (run.usedAt) throw new Error(`this seed was already used at ${run.usedAt}: run pnpm perf:seed again`)
  return () => writeFileSync(usersFile, JSON.stringify({ ...run, usedAt: new Date().toISOString() }, null, 2))
}

function main() {
  const [scenario, argProfile] = process.argv.slice(2)
  const profile = resolveProfile(argProfile, process.env.PROFILE)
  const script = SCENARIOS[scenario]
  if (!script) throw new Error(`scenario must be one of ${Object.keys(SCENARIOS).join(', ')}`)

  const env = {
    BASE_URL: process.env.BASE_URL || DEFAULT_BASE_URL,
    PROFILE: profile,
    PERF_ALLOW_REMOTE_LOAD: process.env.PERF_ALLOW_REMOTE_LOAD,
    PERF_BLOCKED_HOSTS: process.env.PERF_BLOCKED_HOSTS,
    STAGING_USER: process.env.STAGING_USER,
    STAGING_PASS: process.env.STAGING_PASS,
  }
  // Same guard as inside k6, but before Docker even starts
  assertTarget({ ...readConfig(env), scenario })

  const perfDir = join(process.cwd(), 'perf')
  mkdirSync(join(perfDir, '.data'), { recursive: true })
  const markUsed = scenario === 'checkout-rush' ? claimSeededRun(join(perfDir, '.data', 'users.json')) : null

  const result = spawnSync('docker', buildDockerArgs({ script, perfDir, env }), { stdio: 'inherit' })
  markUsed?.()
  if (result.error) throw new Error(`could not start docker: ${result.error.message}`)

  const verifyArgs = VERIFY_STEP[scenario]
  if (!verifyArgs) process.exit(result.status ?? 1)
  // pnpm is a .cmd on Windows, which needs a shell to start
  const verify = spawnSync('pnpm', verifyArgs, { stdio: 'inherit', shell: process.platform === 'win32' })
  process.exit(combineExitCodes(result.status, verify.status ?? 1))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main()
  } catch (err) {
    console.error(`✖ ${err instanceof Error ? err.message : String(err)}`)
    process.exit(1)
  }
}
