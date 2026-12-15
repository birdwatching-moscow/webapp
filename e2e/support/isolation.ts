import { randomUUID } from 'node:crypto'
import { E2E_TEST_EMAIL_DOMAIN } from '../fixtures/seedData'

// Per-test rate-limit budgets. The app limits by client IP (X-Real-IP, set by nginx in production) and by
// email, in memory, for the whole test run: a test that brings its own IP and emails never inherits
// another test's (or its own earlier attempt's) budget.

/** 198.18.0.0/15: reserved for benchmarking, never a real client. 2^17 addresses. */
const RANGE_SIZE = 2 ** 17
const SECOND_OCTET_BASE = 18
const ADDRESSES_PER_WORKER = 20_000
const OCTET = 256

/** A distinct address per (worker, n); n counts the tests a worker has run. */
export function uniqueIp(workerIndex: number, n: number): string {
  const offset = (workerIndex * ADDRESSES_PER_WORKER + n) % RANGE_SIZE
  const second = SECOND_OCTET_BASE + Math.floor(offset / (OCTET * OCTET))
  const third = Math.floor(offset / OCTET) % OCTET
  const fourth = offset % OCTET
  return `198.${second}.${third}.${fourth}`
}

/** A fresh lowercase test email; the seed's reset removes everything under this domain. */
export function uniqueEmail(tag: string): string {
  return `e2e-${tag}-${randomUUID().slice(0, 13)}${E2E_TEST_EMAIL_DOMAIN}`
}
