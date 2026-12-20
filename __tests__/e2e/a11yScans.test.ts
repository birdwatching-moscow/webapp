import { describe, it, expect } from 'vitest'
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
