import { describe, it, expect } from 'vitest'
import { pickActiveSection } from '@/utils/activeSection'

const OFFSET = 100

const sections = (...tops: number[]) => tops.map((top, i) => ({ id: `s${i + 1}`, top }))

describe('pickActiveSection', () => {
  it('returns the first section before any has reached the offset', () => {
    expect(pickActiveSection(sections(300, 900, 1500), OFFSET, false)).toBe('s1')
  })

  it('returns the last section whose top has reached the offset', () => {
    expect(pickActiveSection(sections(-800, -50, 400), OFFSET, false)).toBe('s2')
  })

  it('counts a section sitting exactly at the offset as reached', () => {
    expect(pickActiveSection(sections(-200, OFFSET, 700), OFFSET, false)).toBe('s2')
  })

  it('returns the last section when the page is scrolled to the bottom', () => {
    expect(pickActiveSection(sections(-1200, -300, 450), OFFSET, true)).toBe('s3')
  })

  it('returns null when there are no sections', () => {
    expect(pickActiveSection([], OFFSET, false)).toBeNull()
    expect(pickActiveSection([], OFFSET, true)).toBeNull()
  })
})
