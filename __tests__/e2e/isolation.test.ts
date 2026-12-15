import { describe, it, expect } from 'vitest'
import { uniqueEmail, uniqueIp } from '@/e2e/support/isolation'

// e2e-p1 SC26: every test gets its own rate-limit budget (IP) and its own emails.

const BENCHMARK_RANGE = /^198\.(18|19)\.(\d{1,3})\.(\d{1,3})$/
const CALLS = 10_000
const MAX_OCTET = 255

const isValidBenchmarkIp = (ip: string) => {
  const match = BENCHMARK_RANGE.exec(ip)
  return match !== null && Number(match[2]) <= MAX_OCTET && Number(match[3]) <= MAX_OCTET
}

describe('uniqueIp', () => {
  it('gives distinct addresses in 198.18.0.0/15 for consecutive calls', () => {
    const ips = Array.from({ length: CALLS }, (_, n) => uniqueIp(0, n))

    for (const ip of ips) expect(isValidBenchmarkIp(ip), ip).toBe(true)
    expect(new Set(ips).size).toBe(CALLS)
  })

  it('gives different workers different addresses', () => {
    const ips = [0, 1, 2, 3].flatMap(worker => Array.from({ length: 100 }, (_, n) => uniqueIp(worker, n)))

    expect(new Set(ips).size).toBe(ips.length)
  })
})

describe('uniqueEmail', () => {
  it('gives distinct lowercase @example.test emails carrying the tag', () => {
    const emails = Array.from({ length: 1000 }, () => uniqueEmail('login'))

    for (const email of emails) {
      expect(email).toMatch(/^e2e-login-[a-z0-9-]+@example\.test$/)
    }
    expect(new Set(emails).size).toBe(emails.length)
  })
})
