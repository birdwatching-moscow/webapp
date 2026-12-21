import { FIELD_MAX_LENGTH, HOST_PATTERN, UTM_VALUE_PATTERN } from './constants'

const IPV4_PATTERN = /^\d{1,3}(\.\d{1,3}){3}$/
const WWW_PREFIX = 'www.'

/**
 * Trim and lower-case; a value with any disallowed character is discarded whole (null), never
 * "cleaned up", so an e-mail, URL or name pasted into a mark can't survive. Too long → truncated.
 */
const sanitizeUtm = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null
  const v = value.trim().toLowerCase()
  if (v === '' || !UTM_VALUE_PATTERN.test(v)) return null
  return v.slice(0, max)
}

export const sanitizeSource = (value: unknown) => sanitizeUtm(value, FIELD_MAX_LENGTH.source)
export const sanitizeMedium = (value: unknown) => sanitizeUtm(value, FIELD_MAX_LENGTH.medium)
export const sanitizeCampaign = (value: unknown) => sanitizeUtm(value, FIELD_MAX_LENGTH.campaign)

/** A bare host name only: no scheme, path, port, userinfo or IP literal; leading `www.` dropped. Too long → null. */
export const sanitizeReferrerHost = (value: unknown): string | null => {
  if (typeof value !== 'string') return null
  let host = value.trim().toLowerCase()
  if (host.startsWith(WWW_PREFIX)) host = host.slice(WWW_PREFIX.length)
  if (host === '' || !HOST_PATTERN.test(host) || IPV4_PATTERN.test(host)) return null
  if (!host.includes('.') || host.length > FIELD_MAX_LENGTH.referrerHost) return null
  return host
}
