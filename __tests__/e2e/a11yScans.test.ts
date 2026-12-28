import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { A11Y_SCANS } from '@/e2e/support/a11yScans'

// e2e-p4-a11y SC12: the scan registry is well-formed.

describe('A11Y_SCANS', () => {
  it('is a non-empty array', () => {
    expect(Array.isArray(A11Y_SCANS)).toBe(true)
    expect(A11Y_SCANS.length).toBeGreaterThan(0)
  })

  it('every entry has a non-empty key and path', () => {
    for (const s of A11Y_SCANS) {
      expect(s.key.trim(), `empty key`).not.toBe('')
      expect(s.path.trim(), `key=${s.key}: empty path`).not.toBe('')
    }
  })

  it('all keys are unique', () => {
    const keys = A11Y_SCANS.map(s => s.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('all paths start with /', () => {
    for (const s of A11Y_SCANS) {
      expect(s.path, `key=${s.key}: path must start with /`).toMatch(/^\//)
    }
  })
})

// The admin panel is out of scope for accessibility (owner decision, 2026-12-24): no axe scans of /admin.
describe('no admin a11y scans', () => {
  const A11Y_DIR = join(process.cwd(), 'e2e', 'tests', 'a11y')
  const specs = readdirSync(A11Y_DIR).filter(f => f.endsWith('.spec.ts'))

  it('the registry has no /admin scans', () => {
    const admin = A11Y_SCANS.filter(s => s.key.startsWith('admin') || s.path.startsWith('/admin'))
    expect(admin.map(s => s.key)).toEqual([])
  })

  it('no a11y spec runs an axe scan with an admin key', () => {
    for (const name of specs) {
      const src = readFileSync(join(A11Y_DIR, name), 'utf8')
      expect(src, `${name} scans an admin page`).not.toMatch(/expectNoA11yViolations\([^)]*['"`]admin/)
    }
  })

  it('there is no scan-admin spec', () => {
    expect(specs).not.toContain('scan-admin.spec.ts')
  })

  it('no a11y spec (scan, keyboard or focus) runs as admin or opens /admin', () => {
    for (const name of specs) {
      const src = readFileSync(join(A11Y_DIR, name), 'utf8')
      expect(src, `${name} uses the admin login state`).not.toContain('ADMIN_STATE')
      expect(src, `${name} opens an /admin page`).not.toMatch(/['"`]\/admin/)
    }
  })
})
