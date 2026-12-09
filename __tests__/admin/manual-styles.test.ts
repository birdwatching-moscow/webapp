import { describe, it, expect } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'fs'
import path from 'path'

const STYLE_DIRS = [
  path.join(process.cwd(), 'app', 'admin', 'help'),
  path.join(process.cwd(), 'components', 'admin', 'manual'),
]

const cssFiles = () =>
  STYLE_DIRS.filter(existsSync).flatMap(dir =>
    readdirSync(dir).filter(f => f.endsWith('.module.css')).map(f => path.join(dir, f)),
  )

describe('admin manual styles', () => {
  it('ships at least one CSS module', () => {
    expect(cssFiles().length).toBeGreaterThan(0)
  })

  it('is mobile-first: no max-width media queries', () => {
    const files = cssFiles()
    expect(files.length).toBeGreaterThan(0)
    for (const file of files) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/@media[^{]*max-width/)
    }
  })

  it('lets the permission table scroll sideways instead of overflowing narrow screens', () => {
    const all = cssFiles().map(f => readFileSync(f, 'utf8')).join('\n')
    expect(all).toMatch(/overflow-x:\s*auto/)
  })
})
