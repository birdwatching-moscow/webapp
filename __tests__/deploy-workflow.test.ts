import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// The live site must never run while its .next folder is being rebuilt («client reference manifest
// … does not exist» 500s during deploys), and two deploys must not build in the same folder at once.

const workflow = readFileSync(join(process.cwd(), '.github', 'workflows', 'deploy.yml'), 'utf8')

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
