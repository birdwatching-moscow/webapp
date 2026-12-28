import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// performance-testing SC13: perf data stays out of git; k6 scripts stay out of the app tooling; commands exist.

const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf8').replace(/\r\n/g, '\n')

describe('perf repo hygiene', () => {
  it('perf/.data/ is gitignored (it holds session cookies)', () => {
    expect(read('.gitignore').split('\n')).toContain('perf/.data/')
  })

  it('ESLint ignores the k6 scripts (they import k6/* modules Node cannot resolve)', () => {
    expect(read('eslint.config.mjs')).toContain('"perf/k6/**"')
  })

  it('package.json has the perf commands', () => {
    const { scripts } = JSON.parse(read('package.json')) as { scripts: Record<string, string> }
    for (const name of ['perf:seed', 'perf:smoke', 'perf:browse', 'perf:checkout', 'perf:cleanup']) {
      expect(scripts, name).toHaveProperty(name)
    }
  })
})
