// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'

// robokassa-payment SC45: ЮKassa is gone — no code, config, test or copy names it any more.
const OLD_PROVIDER = /yookassa|yoomoney|юkassa/iu

const ROOT = path.resolve(__dirname, '..')

const EXCLUDED_PREFIXES = [
  'dev/specs/', // the spec explains the migration
  'prisma/migrations/', // history: the column existed
  // Developer docs move to Robokassa in PR 3 (robokassa-docs), which removes these four lines.
  'docs/',
  'dev/runbooks/',
]
const EXCLUDED_FILES = new Set([
  'dev/features/features-history.md',
  'pnpm-lock.yaml',
  '__tests__/no-yookassa.test.ts',
  // PR 3 (robokassa-docs) as well:
  'dev/infrastructure.md',
  'DEPLOY.md',
  'README.md',
  'CLAUDE.md',
  'figma.md',
])
const BINARY = /\.(png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|pdf|zip|gz)$/i
const MAX_BYTES = 2 * 1024 * 1024

/** Tracked and new (not ignored) files: node_modules, .next and .git are never listed. */
const repoFiles = (): string[] =>
  execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter(Boolean)

const scanned = (file: string): boolean =>
  !EXCLUDED_FILES.has(file) && !EXCLUDED_PREFIXES.some(prefix => file.startsWith(prefix)) && !BINARY.test(file)

describe('no ЮKassa left (SC45)', () => {
  it('no scanned file mentions the old payment provider', () => {
    const offenders: string[] = []
    for (const file of repoFiles().filter(scanned)) {
      const full = path.join(ROOT, file)
      if (!existsSync(full) || statSync(full).size > MAX_BYTES) continue
      const lines = readFileSync(full, 'utf8').split('\n')
      lines.forEach((line, index) => {
        if (OLD_PROVIDER.test(line)) offenders.push(`${file}:${index + 1}`)
      })
    }
    expect(offenders).toEqual([])
  })

  it('the pattern catches every spelling', () => {
    for (const spelling of ['YooKassa', 'yookassa.ru', 'YOOKASSA_MODE', 'ЮKassa', 'юkassa', 'yoomoney.ru']) {
      expect(OLD_PROVIDER.test(spelling)).toBe(true)
    }
  })
})
