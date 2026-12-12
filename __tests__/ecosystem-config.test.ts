import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// pm2 measures memory only for the process it started. Both apps used to start through
// bash/pnpm wrappers, so a memory limit would have measured the wrapper, not the Next server.
type PmApp = {
  name: string
  cwd: string
  script: string
  args: string
  interpreter: string
  max_memory_restart: string
  env: Record<string, string>
}

const require = createRequire(import.meta.url)
const loadApps = (): PmApp[] => (require('../ecosystem.config.cjs') as { apps: PmApp[] }).apps
const byName = (name: string) => {
  const app = loadApps().find(a => a.name === name)
  expect(app, `pm2 app ${name}`).toBeDefined()
  return app as PmApp
}

const NEXT_BIN = 'node_modules/next/dist/bin/next'
const MEMORY_LIMIT = '600M'

describe('ecosystem.config.cjs — pm2 apps', () => {
  it.each([
    ['birdwatching', '/home/deploy/staging/birdwatching_moscow', '3000'],
    ['birdwatching-prod', '/home/deploy/prod/birdwatching_moscow', '3001'],
  ])('%s runs from %s on port %s in production mode', (name, cwd, port) => {
    const app = byName(name)
    expect(app.cwd).toBe(cwd)
    expect(app.env).toMatchObject({ PORT: port, NODE_ENV: 'production' })
  })

  it.each(['birdwatching', 'birdwatching-prod'])('%s runs the Next server directly with node, so pm2 measures its memory', name => {
    const app = byName(name)
    expect(app.script).toBe(NEXT_BIN)
    expect(app.args).toBe('start')
    expect(app.interpreter).toBe('node')
  })

  it.each(['birdwatching', 'birdwatching-prod'])('%s is restarted by pm2 above the memory limit', name => {
    expect(byName(name).max_memory_restart).toBe(MEMORY_LIMIT)
  })

  it('defines exactly the apps the deploy workflow restarts', () => {
    const workflow = readFileSync(join(process.cwd(), '.github/workflows/deploy.yml'), 'utf8')
    const restarted = [...workflow.matchAll(/pm2 restart (\S+)/g)].map(m => m[1]).sort()
    expect(loadApps().map(a => a.name).sort()).toEqual(restarted)
  })
})
