import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Dependabot PRs #188–#191 into staging: E2E failed on all of them (Dependabot runs get no repository secrets,
// so BASE_URL was empty), and no lint / typecheck / unit tests ran, because ci.yml only covered PRs into main.

const workflow = (name: string) =>
  readFileSync(join(process.cwd(), '.github', 'workflows', name), 'utf8').replace(/\r\n/g, '\n')

/** One job's block, up to the next top-level job. */
const job = (text: string, name: string): string => {
  const start = text.indexOf(`\n  ${name}:\n`)
  expect(start, `job ${name}`).toBeGreaterThan(-1)
  const rest = text.slice(start + 1)
  const next = rest.slice(1).search(/\n {2}[a-z-]+:\n/)
  return next === -1 ? rest : rest.slice(0, next + 1)
}

describe('ci.yml: lint, typecheck, tests and build on every PR', () => {
  it('runs on PRs into main and into staging', () => {
    expect(workflow('ci.yml')).toMatch(/pull_request:\n\s+branches: \[main, staging\]/)
  })

  it('still runs on pushes to main', () => {
    expect(workflow('ci.yml')).toMatch(/push:\n\s+branches: \[main\]/)
  })
})

describe('playwright.yml: skipped on Dependabot PRs (no secrets, and it tests the deployed staging, not the PR)', () => {
  it('the E2E job does not run for dependabot[bot]', () => {
    expect(job(workflow('playwright.yml'), 'test')).toMatch(/\n {4}if: github\.actor != 'dependabot\[bot\]'\n/)
  })

  it('merge-reports does not run when E2E was skipped (there are no reports to merge)', () => {
    expect(job(workflow('playwright.yml'), 'merge-reports'))
      .toMatch(/\n {4}if: always\(\) && needs\.test\.result != 'skipped'\n/)
  })

  it('still runs on pushes to staging and on other PRs into staging', () => {
    const text = workflow('playwright.yml')
    expect(text).toMatch(/push:\n\s+branches: \[staging\]/)
    expect(text).toMatch(/pull_request:\n\s+branches: \[staging\]/)
  })
})
