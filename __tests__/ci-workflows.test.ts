import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Dependabot PRs #188–#191 into staging: E2E failed on all of them (Dependabot runs get no repository secrets,
// so BASE_URL was empty), and no lint / typecheck / unit tests ran, because ci.yml only covered PRs into main.

const workflow = (name: string) =>
  readFileSync(join(process.cwd(), '.github', 'workflows', name), 'utf8').replace(/\r\n/g, '\n')

/** One job's block, up to the next top-level job (job ids may hold digits: e2e, e2e-webkit). */
const job = (text: string, name: string): string => {
  const start = text.indexOf(`\n  ${name}:\n`)
  expect(start, `job ${name}`).toBeGreaterThan(-1)
  const rest = text.slice(start + 1)
  const next = rest.slice(1).search(/\n {2}[a-z0-9-]+:\n/)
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

describe('playwright.yml: post-deploy smoke of staging (e2e-coverage SC15)', () => {
  // Pushes used to start E2E together with Deploy, so E2E usually tested the previous version.
  // On PRs it tested the deployed staging, not the PR: the PR suite is now the E2E job in ci.yml.

  it('runs when Deploy completes for staging, and by hand; not on pushes or PRs', () => {
    const text = workflow('playwright.yml')
    expect(text).toMatch(/workflow_run:\n\s+workflows: \[Deploy\]\n\s+types: \[completed\]\n\s+branches: \[staging\]/)
    expect(text).toMatch(/\n {2}workflow_dispatch:/)
    expect(text).not.toMatch(/\n {2}push:/)
    expect(text).not.toMatch(/\n {2}pull_request:/)
  })

  it('after a deploy, runs only when the deploy succeeded', () => {
    expect(job(workflow('playwright.yml'), 'smoke'))
      .toContain("github.event_name == 'workflow_run' && github.event.workflow_run.conclusion == 'success'")
  })

  it('checks out the deployed commit (workflow_run defaults to the latest commit of main)', () => {
    expect(job(workflow('playwright.yml'), 'smoke'))
      .toMatch(/uses: actions\/checkout@v4\n\s+with:\n\s+ref: \$\{\{ github\.event\.workflow_run\.head_sha \}\}/)
  })

  it('runs only the read-only smoke project, in one job', () => {
    const text = workflow('playwright.yml')
    expect(job(text, 'smoke')).toContain('pnpm exec playwright test --project=smoke')
    expect(text).not.toContain('--shard')
    expect(text).not.toContain('merge-reports')
  })

  it('needs only the staging URL and basic-auth secrets', () => {
    const secrets = [...workflow('playwright.yml').matchAll(/secrets\.([A-Z_]+)/g)].map(m => m[1])
    expect(new Set(secrets)).toEqual(new Set(['STAGING_URL', 'STAGING_USER', 'STAGING_PASS']))
  })

  it('never runs two smoke runs at once', () => {
    expect(workflow('playwright.yml')).toMatch(/\nconcurrency:\n\s+group: e2e-staging\n\s+cancel-in-progress: false\n/)
  })
})

/** Every E2E job runs the app with the same CI-only values (none of them a secret). */
const LOCAL_APP_ENV = [
  ['DATABASE_URL', 'postgresql://postgres:postgres@localhost:5432/e2e'],
  ['ROBOKASSA_MODE', 'stub'],
  ['ROBOKASSA_VERIFY_IP', "'false'"],
  ['APP_URL', 'http://localhost:3000'],
  ['AUTH_URL', 'http://localhost:3000'],
  ['NEXT_PUBLIC_APP_URL', 'http://localhost:3000'],
  ['BASE_URL', 'http://localhost:3000'],
]

describe("ci.yml: E2E against the PR's own app (e2e-coverage SC14)", () => {
  const e2e = () => job(workflow('ci.yml'), 'e2e')

  it('is named as the required check', () => {
    expect(e2e()).toMatch(/\n {4}name: E2E \(local app\)\n/)
  })

  it('can also be started by hand, and is not added to staging pushes', () => {
    const text = workflow('ci.yml')
    expect(text).toMatch(/\n {2}workflow_dispatch:/)
    expect(text).toMatch(/push:\n\s+branches: \[main\]\n/)
  })

  it('has no path filters (a required check must report on every PR)', () => {
    expect(workflow('ci.yml')).not.toMatch(/\n\s+paths(-ignore)?:/)
  })

  it('has its own Postgres service', () => {
    expect(e2e()).toMatch(/services:\n\s+postgres:\n\s+image: postgres:16-alpine/)
  })

  it('uses no repository secrets (Dependabot PRs get none)', () => {
    expect(e2e()).not.toContain('secrets.')
  })

  it.each(LOCAL_APP_ENV)('sets %s for the local app', (name, value) => {
    expect(e2e()).toContain(`${name}: ${value}`)
  })

  it('sets a CI-only AUTH_SECRET', () => {
    expect(e2e()).toMatch(/AUTH_SECRET: ci-only-[\w-]{24,}/)
  })

  it('migrates, seeds twice (proving the seed is idempotent), builds and runs the local projects, in that order', () => {
    const text = e2e()
    const steps = [
      'pnpm exec prisma migrate deploy',
      'pnpm e2e:seed',
      'pnpm e2e:seed',
      'pnpm build',
      // e2e-p1 adds auth, admin and forms; e2e-p2 adds pages and mobile; e2e-p3 adds admin-edit; e2e-p4-a11y adds a11y;
      // e2e-p4-login adds auth-edge
      'pnpm exec playwright test --project=smoke --project=api --project=purchase --project=auth --project=admin --project=forms --project=pages --project=mobile --project=admin-edit --project=a11y --project=auth-edge\n',
    ]
    let from = 0
    for (const step of steps) {
      const at = text.indexOf(step, from)
      expect(at, step).toBeGreaterThan(-1)
      from = at + step.length
    }
  })

  it('builds through the pnpm script, never next build directly (CSP nonces)', () => {
    expect(e2e()).not.toContain('next build')
  })

  // e2e-p4-webkit SC10: the required check is untouched by the WebKit job
  it('installs only Chromium, under its own cache key', () => {
    expect(e2e()).toContain('run: pnpm exec playwright install --with-deps chromium\n')
    expect(e2e()).toContain("key: playwright-${{ hashFiles('pnpm-lock.yaml') }}")
  })

  it('uploads the report when it fails', () => {
    expect(e2e()).toMatch(/if: failure\(\)\n\s+uses: actions\/upload-artifact@v4/)
  })
})

// e2e-p4-webkit SC9: Safari and iPhone run in their own parallel job, so a WebKit flake never blocks the
// required check, and the two jobs never cancel each other or clash on the report artifact
describe('ci.yml: E2E in WebKit, a separate job', () => {
  const webkit = () => job(workflow('ci.yml'), 'e2e-webkit')
  const e2eJob = () => job(workflow('ci.yml'), 'e2e')

  it('is named E2E (WebKit)', () => {
    expect(webkit()).toMatch(/\n {4}name: E2E \(WebKit\)\n/)
  })

  it('has its own Postgres service and uses no repository secrets', () => {
    expect(webkit()).toMatch(/services:\n\s+postgres:\n\s+image: postgres:16-alpine/)
    expect(webkit()).not.toContain('secrets.')
  })

  it.each(LOCAL_APP_ENV)('sets %s like the main E2E job', (name, value) => {
    expect(webkit()).toContain(`${name}: ${value}`)
  })

  it('sets the same CI-only AUTH_SECRET as the main E2E job', () => {
    const secret = (text: string) => /AUTH_SECRET: (ci-only-[\w-]{24,})/.exec(text)?.[1]
    expect(secret(webkit())).toBeDefined()
    expect(secret(webkit())).toBe(secret(e2eJob()))
  })

  it('installs Chromium (for setup) and WebKit, cached under its own key', () => {
    expect(webkit()).toContain('run: pnpm exec playwright install --with-deps chromium webkit\n')
    const key = /key: (playwright-[^\n]+)/.exec(webkit())?.[1]
    expect(key).toBe("playwright-chromium-webkit-${{ hashFiles('pnpm-lock.yaml') }}")
    expect(e2eJob()).not.toContain(key!)
  })

  it('has its own concurrency group, so it never cancels the main E2E job', () => {
    expect(webkit()).toMatch(/concurrency:\n\s+group: e2e-webkit-\$\{\{ github\.ref \}\}\n\s+cancel-in-progress: true/)
    expect(webkit()).toMatch(/timeout-minutes: 25\n/)
  })

  it('migrates, seeds twice, builds and runs exactly the four WebKit projects, in that order', () => {
    const text = webkit()
    const steps = [
      'pnpm exec prisma migrate deploy',
      'pnpm e2e:seed && pnpm e2e:seed',
      'pnpm build',
      'pnpm exec playwright test --project=safari-desktop --project=iphone --project=iphone-purchase --project=iphone-auth\n',
    ]
    let from = 0
    for (const step of steps) {
      const at = text.indexOf(step, from)
      expect(at, step).toBeGreaterThan(-1)
      from = at + step.length
    }
    expect(text).not.toContain('next build')
  })

  it('uploads its report under its own name when it fails', () => {
    expect(webkit()).toMatch(/if: failure\(\)\n\s+uses: actions\/upload-artifact@v4\n\s+with:\n\s+name: e2e-webkit-report\n/)
  })
})

// e2e-p4-login SC12: the login edge cases change seeded rows, so their project runs one test at a time per file
describe('playwright.config.ts: the auth-edge project', () => {
  const config = readFileSync(join(process.cwd(), 'playwright.config.ts'), 'utf8').replace(/\r\n/g, '\n')
  const project = (): string => {
    const start = config.indexOf("name: 'auth-edge'")
    expect(start, 'auth-edge project').toBeGreaterThan(-1)
    return config.slice(start, config.indexOf('\n    },', start))
  }

  it('matches only tests/auth-edge, one test at a time, with its own IP per test', () => {
    const block = project()
    expect(block).toContain(String.raw`testMatch: /tests\/auth-edge\/.+\.spec\.ts$/`)
    expect(block).toContain('fullyParallel: false')
    expect(block).toContain('isolateIp: IS_LOCAL')
    expect(block).toContain("dependencies: ['setup']")
  })
})
