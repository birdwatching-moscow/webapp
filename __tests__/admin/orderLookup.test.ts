import { describe, it, expect } from 'vitest'
import { parseOrderQuery, MAX_REF_MATCHES } from '@/lib/admin/orderLookup'

const UUID = '3f2b8c1e-aaaa-4bbb-8ccc-1234567890ab'

describe('parseOrderQuery (SC-1)', () => {
  it.each([
    [UUID, UUID],
    [UUID.toUpperCase(), UUID],
    [`  ${UUID}  `, UUID],
  ])('%j is an order id', (input, id) => {
    expect(parseOrderQuery(input)).toEqual({ kind: 'id', id })
  })

  it.each([['BW-1a2B'], ['bw1A2b'], [' BW-1A2B ']])('%j is a support reference', (input) => {
    expect(parseOrderQuery(input)).toEqual({ kind: 'ref', suffix: '1a2b' })
  })

  it.each([[''], ['   '], [undefined]])('%j is empty', (input) => {
    expect(parseOrderQuery(input)).toEqual({ kind: 'empty' })
  })

  it.each([['BW-12'], ['BW-GGGG'], ['BW-12345'], [`${UUID}x`], ["'; DROP"], ['order 3f2b8c1e']])('%j is invalid', (input) => {
    expect(parseOrderQuery(input)).toEqual({ kind: 'invalid' })
  })

  it('lists at most 20 matches for a reference', () => {
    expect(MAX_REF_MATCHES).toBe(20)
  })
})
