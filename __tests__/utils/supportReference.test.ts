import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { makeSupportReference } from '@/utils/supportReference'

describe('makeSupportReference (SC-17)', () => {
  it('is BW- plus the last 4 hex chars of the id, uppercase', () => {
    expect(makeSupportReference('3f2b8c1e-aaaa-bbbb-cccc-1234567890ab')).toBe('BW-90AB')
  })

  it('ignores dashes', () => {
    expect(makeSupportReference('3f2b8c1e-aaaa-bbbb-cccc-12345678-0ab')).toBe('BW-80AB')
  })

  it('is the one formula CheckoutModal uses', () => {
    const source = readFileSync(join(process.cwd(), 'components', 'purchase', 'CheckoutModal.tsx'), 'utf8')
    expect(source).toContain("from '@/utils/supportReference'")
    expect(source).not.toMatch(/function makeSupportReference/)
  })
})
