import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// The live site must never run while its .next folder is being rebuilt («client reference manifest
// … does not exist» 500s during deploys), and two deploys must not build in the same folder at once.

// Normalised: with core.autocrlf (Windows checkouts) the file has \r\n line endings.
const workflow = readFileSync(join(process.cwd(), '.github', 'workflows', 'deploy.yml'), 'utf8').replace(/\r\n/g, '\n')

/** The `script: |` block of one job, by its pm2 app name. */
const scriptFor = (pm2App: string): string => {
  const end = workflow.indexOf(`pm2 restart ${pm2App}\n`) >= 0
    ? workflow.indexOf(`pm2 restart ${pm2App}\n`)
    : workflow.indexOf(`pm2 restart ${pm2App}`)
  expect(end, `pm2 restart ${pm2App}`).toBeGreaterThan(-1)
  const start = workflow.lastIndexOf('script: |', end)
  return workflow.slice(start, end + `pm2 restart ${pm2App}`.length)
}

describe('deploy workflow — no overlapping deploys', () => {
  it('queues deploys of the same branch instead of running them at once', () => {
    expect(workflow).toMatch(/concurrency:\s*\n\s+group: deploy-\$\{\{ github\.ref \}\}\s*\n\s+cancel-in-progress: false/)
  })
})

describe.each([['staging', 'birdwatching'], ['production', 'birdwatching-prod']])('deploy workflow — %s builds aside, then swaps', (_env, app) => {
  it('builds into .next-build, not into the live .next', () => {
    const script = scriptFor(app)
    expect(script).toContain('NEXT_DIST_DIR=.next-build pnpm build')
    expect(script).not.toMatch(/^\s*pnpm build\s*$/m)
  })

  it('swaps the new build in right before the restart', () => {
    const script = scriptFor(app)
    const build = script.indexOf('NEXT_DIST_DIR=.next-build pnpm build')
    const swap = script.indexOf('mv .next-build .next')
    const restart = script.indexOf(`pm2 restart ${app}`)
    expect(swap).toBeGreaterThan(build)
    expect(restart).toBeGreaterThan(swap)
    expect(script.slice(build, swap)).toContain('mv .next .next-prev')
  })

  it('starts from a clean build folder', () => {
    const script = scriptFor(app)
    expect(script.indexOf('rm -rf .next-build')).toBeLessThan(script.indexOf('NEXT_DIST_DIR=.next-build pnpm build'))
    expect(script.indexOf('rm -rf .next-build')).toBeGreaterThan(-1)
  })
})

// A tab opened before a deploy holds the old build's Server Action IDs; submitting a form then
// fails with 409 + x-nextjs-action-not-found. A per-deploy NEXT_DEPLOYMENT_ID lets Next detect the
// skew and do a full page reload instead.
describe.each([['staging', 'birdwatching'], ['production', 'birdwatching-prod']])('deploy workflow — %s stamps a deployment ID', (_env, app) => {
  it('builds with NEXT_DEPLOYMENT_ID set to the deployed commit', () => {
    const script = scriptFor(app)
    const buildLine = script.split('\n').find((line) => line.includes('pnpm build')) ?? ''
    expect(buildLine).toMatch(/NEXT_DEPLOYMENT_ID="?\$\(git rev-parse --short HEAD\)"?/)
  })
})

// Each `pm2 restart` bumps pm2's restart counter; without this, several deploys in one hour
// look like a crash loop to scripts/ops/check-pm2.mjs and the server-pm2 heartbeat alerts.
describe.each([['staging', 'birdwatching'], ['production', 'birdwatching-prod']])('deploy workflow — %s tells the pm2 check about the restart', (_env, app) => {
  it('right after the restart, records it as a deploy restart without failing the deploy', () => {
    const restart = `pm2 restart ${app}\n`
    const at = workflow.indexOf(restart)
    expect(at).toBeGreaterThan(-1)
    const nextLine = workflow.slice(at + restart.length).split('\n')[0].trim()
    expect(nextLine).toBe(`node scripts/ops/check-pm2.mjs --deployed ${app} || true`)
  })
})

// 2026-12-25, PR #240: the staging build failed type checking, yet the script went on, swapped the
// half-built .next-build in, deleted the working build and restarted — a green run and a 502 site.
describe.each([['staging', 'birdwatching'], ['production', 'birdwatching-prod']])('deploy workflow — %s stops on the first failure', (_env, app) => {
  it('turns on set -e before the first command, so a failed step leaves the live build serving', () => {
    const script = scriptFor(app)
    const lines = script.split('\n').slice(1).map((line) => line.trim()).filter((line) => line && !line.startsWith('#'))
    expect(lines[0]).toMatch(/^set -e(uo pipefail)?$/)
  })
})

// tsconfig includes .next/types: the live build's generated route types. After a route is deleted they
// point at files that no longer exist, and the new build's type check fails (TS2307). They are not used at
// runtime, so the deploy drops them before building.
describe.each([['staging', 'birdwatching'], ['production', 'birdwatching-prod']])('deploy workflow — %s ignores the live build\'s types', (_env, app) => {
  it('removes .next/types before building', () => {
    const script = scriptFor(app)
    const removal = script.indexOf('rm -rf .next/types')
    expect(removal).toBeGreaterThan(-1)
    expect(removal).toBeLessThan(script.indexOf('NEXT_DIST_DIR=.next-build pnpm build'))
  })
})
