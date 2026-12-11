import { timingSafeEqual } from 'node:crypto'

const BEARER_PREFIX = 'Bearer '

/** `Authorization: Bearer <CRON_SECRET>`, compared in constant time. Shared by all cron routes. */
export const isAuthorizedCronRequest = (header: string | null, secret: string): boolean => {
  if (!header?.startsWith(BEARER_PREFIX)) return false
  const given = Buffer.from(header.slice(BEARER_PREFIX.length))
  const expected = Buffer.from(secret)
  return given.length === expected.length && timingSafeEqual(given, expected)
}
