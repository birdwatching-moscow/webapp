import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Dependabot PR #182 bumped typescript ^5 → ^7 inside a 14-package group: typescript-eslint refuses TS 7, so
// `pnpm lint` crashed and blocked every other update. It also targeted main and split next / eslint-config-next.

const config = readFileSync(join(process.cwd(), '.github', 'dependabot.yml'), 'utf8').replace(/\r\n/g, '\n')

/** The block of one group, up to the next group or the end of `groups:`. */
const group = (name: string): string => {
  const start = config.indexOf(`\n      ${name}:\n`)
  expect(start, `group ${name}`).toBeGreaterThan(-1)
  const rest = config.slice(start + 1)
  const next = rest.slice(1).search(/\n {6}[a-z-]+:\n|\n {4}[a-z-]+:/)
  return next === -1 ? rest : rest.slice(0, next + 1)
}

describe('dependabot.yml', () => {
  it('opens PRs into staging, never main', () => {
    expect(config).toMatch(/\n {4}target-branch: staging\n/)
  })

  it('updates next and eslint-config-next together, in the first group (a dependency joins the first group it matches)', () => {
    const groupNames = [...config.matchAll(/\n {6}([a-z-]+):\n/g)].map(m => m[1])
    expect(groupNames[0]).toBe('nextjs')
    const nextjs = group('nextjs')
    expect(nextjs).toMatch(/- "?next"?\n/)
    expect(nextjs).toMatch(/- "?eslint-config-next"?\n/)
  })

  it.each(['dev-dependencies', 'production-dependencies'])(
    '%s takes only minor and patch: each major update gets its own PR',
    (name) => {
      const block = group(name)
      expect(block).toMatch(/update-types:\n\s+- "?minor"?\n\s+- "?patch"?/)
      expect(block).not.toMatch(/- "?major"?/)
    },
  )

  it('ignores typescript majors until typescript-eslint supports TS 7', () => {
    expect(config).toMatch(
      /- dependency-name: "?typescript"?\n\s+update-types: \["version-update:semver-major"\]/,
    )
  })
})
