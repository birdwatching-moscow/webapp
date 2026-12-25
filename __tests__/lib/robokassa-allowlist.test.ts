// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { ROBOKASSA_IP_ALLOWLIST, isRobokassaIp } from '@/lib/payments/robokassa/allowlist'

// Spec: dev/specs/robokassa-payment/spec.md — SC10.

describe('ROBOKASSA_IP_ALLOWLIST', () => {
  it('lists the two documented ResultURL source addresses', () => {
    expect([...ROBOKASSA_IP_ALLOWLIST].sort()).toEqual(['185.59.216.65/32', '185.59.217.65/32'])
  })
})

describe('isRobokassaIp (SC10)', () => {
  it.each(['185.59.216.65', '185.59.217.65'])('%s is allowed', (ip) => {
    expect(isRobokassaIp(ip)).toBe(true)
  })

  it.each(['185.59.216.64', '185.59.216.66', '185.59.217.64', '185.59.217.66', '185.59.218.65'])(
    'neighbour %s is not allowed',
    (ip) => {
      expect(isRobokassaIp(ip)).toBe(false)
    },
  )

  it.each(['185.71.76.1', '77.75.156.11', '2a02:5180::1'])('a former payment provider address %s is not allowed', (ip) => {
    expect(isRobokassaIp(ip)).toBe(false)
  })

  it('IPv4-mapped IPv6 of an allowed address is allowed', () => {
    expect(isRobokassaIp('::ffff:185.59.216.65')).toBe(true)
    expect(isRobokassaIp('::ffff:185.59.216.66')).toBe(false)
  })

  it.each(['', 'unknown', 'not-an-ip', '185.59.216.65/32', ' 185.59.216.65', '999.59.216.65'])(
    '%j is not allowed and does not throw',
    (ip) => {
      expect(() => isRobokassaIp(ip)).not.toThrow()
      expect(isRobokassaIp(ip)).toBe(false)
    },
  )
})
