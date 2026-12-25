import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// performance-testing [R2] SC16 (perf.yml), SC17 (check-email.js moved under perf/k6).
// Text checks like deploy-workflow.test.ts; normalised for core.autocrlf checkouts.

const read = (...parts: string[]) => readFileSync(join(process.cwd(), ...parts), 'utf8').replace(/\r\n/g, '\n')
const workflow = () => read('.github', 'workflows', 'perf.yml')

/** Top-level `on:` block. */
const triggers = () => {
  const text = workflow()
  const start = text.indexOf('\non:\n')
  expect(start, 'on: block').toBeGreaterThan(-1)
  const end = text.indexOf('\n\n', start + 1)
  return text.slice(start, end === -1 ? undefined : end)
}

describe('perf.yml (SC16)', () => {
  it('runs on PRs into staging and main, and by hand', () => {
    const on = triggers()
    expect(on).toMatch(/pull_request:\n\s+branches: \[staging, main\]/)
    expect(on).toContain('workflow_dispatch:')
    expect(on).not.toMatch(/\n {2}push:/)
  })

  it('has its own Postgres service', () => {
    expect(workflow()).toMatch(/services:\n\s+postgres:\n\s+image: postgres:16/)
  })

  it('pays only through the stub and uses no repository secrets', () => {
    expect(workflow()).toMatch(/ROBOKASSA_MODE: stub/)
    expect(workflow()).not.toContain('secrets.')
  })

  it('generates AUTH_SECRET in the job', () => {
    expect(workflow()).toMatch(/AUTH_SECRET=\$\(openssl rand -hex 32\)" >> "?\$GITHUB_ENV"?/)
  })

  it('builds and starts the app, then waits for it', () => {
    const text = workflow()
    expect(text).toContain('pnpm build')
    expect(text).toMatch(/pnpm start .*&/)
    expect(text).toContain('http://localhost:3000')
  })

  it('runs seed, then the checkout rush, then the smoke, the k6 steps with PROFILE ci', () => {
    const text = workflow()
    const seed = text.indexOf('pnpm perf:seed')
    const checkout = text.indexOf('pnpm perf:checkout')
    const smoke = text.indexOf('pnpm perf:smoke')
    expect(seed).toBeGreaterThan(-1)
    expect(checkout).toBeGreaterThan(seed)
    expect(smoke).toBeGreaterThan(checkout)
    expect(text.match(/PROFILE: ci/g)?.length).toBeGreaterThanOrEqual(2)
  })

  it('uploads the app log when the job fails', () => {
    expect(workflow()).toMatch(/if: failure\(\)\n\s+uses: actions\/upload-artifact@v4/)
  })

  it('has a time limit', () => {
    expect(workflow()).toMatch(/timeout-minutes: \d+/)
  })
})

describe('check-email.js lives under perf/k6 (SC17)', () => {
  /** sha256 of k6/check-email.js at 373bdd6, LF line endings: the move must not change it */
  const ORIGINAL_SHA256 = '48671dbac1a05b4bae783965f2a9a2b0fcbbb1b3b7f7609fb86018250fc271d6'

  it('is moved with identical content', () => {
    expect(existsSync(join(process.cwd(), 'k6', 'check-email.js'))).toBe(false)
    const content = read('perf', 'k6', 'check-email.js')
    expect(createHash('sha256').update(content).digest('hex')).toBe(ORIGINAL_SHA256)
  })

  it('k6.yml runs it from the new path', () => {
    const k6Workflow = read('.github', 'workflows', 'k6.yml')
    expect(k6Workflow).toContain('filename: perf/k6/check-email.js')
    expect(k6Workflow).not.toContain('filename: k6/check-email.js')
  })
})
