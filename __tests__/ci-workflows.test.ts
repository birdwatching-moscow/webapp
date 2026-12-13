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

describe('playwright.yml: E2E tests staging after the deploy, not during it', () => {
  // Pushes used to start E2E together with Deploy, so E2E usually tested the previous version.

  it('runs when Deploy completes for staging, no longer on the push itself', () => {
    const text = workflow('playwright.yml')
    expect(text).toMatch(/workflow_run:\n\s+workflows: \[Deploy\]\n\s+types: \[completed\]\n\s+branches: \[staging\]/)
    expect(text).not.toMatch(/\n {2}push:/)
  })

  it('still runs on PRs into staging', () => {
    expect(workflow('playwright.yml')).toMatch(/pull_request:\n\s+branches: \[staging\]/)
  })

  it('after a deploy, runs only when the deploy succeeded', () => {
    expect(job(workflow('playwright.yml'), 'test'))
      .toContain("github.event_name == 'workflow_run' && github.event.workflow_run.conclusion == 'success'")
  })

  it('on PRs, is still skipped for dependabot[bot] (no secrets, and it tests the deployed staging, not the PR)', () => {
    expect(job(workflow('playwright.yml'), 'test'))
      .toContain("github.event_name == 'pull_request' && github.actor != 'dependabot[bot]'")
  })

  it.each(['test', 'merge-reports'])(
    '%s checks out the deployed commit (workflow_run defaults to the latest commit of main)',
    (name) => {
      expect(job(workflow('playwright.yml'), name))
        .toMatch(/uses: actions\/checkout@v4\n\s+with:\n\s+ref: \$\{\{ github\.event\.workflow_run\.head_sha \}\}/)
    },
  )

  it('merge-reports does not run when E2E was skipped (there are no reports to merge)', () => {
    expect(job(workflow('playwright.yml'), 'merge-reports'))
      .toMatch(/\n {4}if: always\(\) && needs\.test\.result != 'skipped'\n/)
  })
})
