import { describe, it, expect } from 'vitest'
import { coverAlt } from '@/utils/coverAlt'

const TITLE = 'Утки на прудах Царицына'

describe('coverAlt', () => {
  it('returns the cover description when it is set', () => {
    expect(coverAlt({ coverPhotoAlt: 'Кряква плывёт по пруду', title: TITLE })).toBe('Кряква плывёт по пруду')
  })

  it('trims the cover description', () => {
    expect(coverAlt({ coverPhotoAlt: '  Кряква плывёт по пруду ', title: TITLE })).toBe('Кряква плывёт по пруду')
  })

  it.each([[null], [undefined], [''], ['   ']])('falls back to the title for %j', (coverPhotoAlt) => {
    expect(coverAlt({ coverPhotoAlt, title: TITLE })).toBe(TITLE)
  })
})
