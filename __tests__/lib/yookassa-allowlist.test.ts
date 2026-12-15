import { describe, it, expect } from 'vitest'
import { YOOKASSA_IP_ALLOWLIST, isYooKassaIp } from '@/lib/payments/yookassa/allowlist'
import { isIpInRanges } from '@/lib/ipRanges'

// Spec: dev/specs/yookassa-webhook-verification/spec.md — SC1–SC5.

describe('YOOKASSA_IP_ALLOWLIST', () => {
  it('lists the 7 ranges from the ЮKassa docs', () => {
    expect([...YOOKASSA_IP_ALLOWLIST].sort()).toEqual([
      '185.71.76.0/27',
      '185.71.77.0/27',
      '2a02:5180::/32',
      '77.75.153.0/25',
      '77.75.154.128/25',
      '77.75.156.11/32',
      '77.75.156.35/32',
    ])
  })
})

describe('isYooKassaIp', () => {
  it.each([
    '185.71.76.0', '185.71.76.31',
    '185.71.77.0', '185.71.77.31',
    '77.75.153.0', '77.75.153.127',
    '77.75.154.128', '77.75.154.255',
    '77.75.156.11', '77.75.156.35',
  ])('SC1: %s (first/last address of a range, or a listed address) is allowed', (ip) => {
    expect(isYooKassaIp(ip)).toBe(true)
  })

  it.each([
    '185.71.76.32', '185.71.75.255',
    '185.71.77.32',
    '77.75.153.128', '77.75.152.255',
    '77.75.154.127',
    '77.75.156.12', '77.75.156.34',
    '1.2.3.4',
  ])('SC2: %s (just outside a range) is not allowed', (ip) => {
    expect(isYooKassaIp(ip)).toBe(false)
  })

  it.each(['2a02:5180::1', '2a02:5180:ffff::1', '2a02:5180:1234:5678::abcd'])('SC3: IPv6 %s inside 2a02:5180::/32 is allowed', (ip) => {
    expect(isYooKassaIp(ip)).toBe(true)
  })

  it.each(['2a02:5181::1', '2a02:517f::1', '::1'])('SC3: IPv6 %s outside the range is not allowed', (ip) => {
    expect(isYooKassaIp(ip)).toBe(false)
  })

  it('SC4: IPv4-mapped IPv6 of an allowed address is allowed, of another address is not', () => {
    expect(isYooKassaIp('::ffff:185.71.76.1')).toBe(true)
    expect(isYooKassaIp('::ffff:1.2.3.4')).toBe(false)
  })

  it.each(['', 'unknown', 'not-an-ip', '185.71.76.0/27', '999.1.1.1', ' 185.71.76.1'])(
    'SC5: %j is not allowed and does not throw',
    (ip) => {
      expect(() => isYooKassaIp(ip)).not.toThrow()
      expect(isYooKassaIp(ip)).toBe(false)
    },
  )
})

describe('isIpInRanges', () => {
  it('treats an entry without a prefix as a single address', () => {
    expect(isIpInRanges('185.71.76.0', ['185.71.76.0'])).toBe(true)
    expect(isIpInRanges('185.71.76.1', ['185.71.76.0'])).toBe(false)
    expect(isIpInRanges('2a02:5180::1', ['2a02:5180::1'])).toBe(true)
  })

  it('returns false for an empty list', () => {
    expect(isIpInRanges('185.71.76.0', [])).toBe(false)
  })
})
