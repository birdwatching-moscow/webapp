import { ADMIN_PATH_PREFIX } from '@/lib/constants'
import {
  ATTRIBUTION_COOKIE_MAX_LENGTH,
  ATTRIBUTION_COOKIE_NAME,
  BOT_USER_AGENT_MARKERS,
  PAYMENT_PROVIDER_HOSTS,
} from './constants'
import { sanitizeCampaign, sanitizeMedium, sanitizeReferrerHost, sanitizeSource } from './sanitize'

export interface Attribution {
  source: string | null
  medium: string | null
  campaign: string | null
  referrerHost: string | null
}

const EMPTY: Attribution = { source: null, medium: null, campaign: null, referrerHost: null }

/** Short cookie keys, in serialisation order. */
const KEYS = { source: 's', medium: 'm', campaign: 'c', referrerHost: 'r' } as const
const FIELDS = Object.keys(KEYS) as (keyof Attribution)[]

const HTTP_PROTOCOLS = new Set(['http:', 'https:'])
const WWW_PREFIX = 'www.'
/** Last path segment with a file extension: images, robots.txt, sitemap.xml… */
const ASSET_PATH_PATTERN = /\.[a-z0-9]+$/i
const PREFETCH = 'prefetch'
const RSC_SEARCH_PARAM = '_rsc'

const hasAnyField = (a: Attribution) => FIELDS.some(f => a[f] !== null)

const stripWww = (host: string) => (host.startsWith(WWW_PREFIX) ? host.slice(WWW_PREFIX.length) : host)

/** `host` is `base` or one of its subdomains. */
const isHostOrSubdomain = (host: string, base: string) => host === base || host.endsWith(`.${base}`)

/** The host of a foreign http(s) Referer, or null for our own site, the payment provider, or junk. */
const foreignReferrerHost = (referer: string | null, requestHost: string): string | null => {
  if (!referer) return null
  let url: URL
  try {
    url = new URL(referer)
  } catch {
    return null
  }
  if (!HTTP_PROTOCOLS.has(url.protocol)) return null
  const host = sanitizeReferrerHost(url.hostname)
  if (!host) return null
  const own = stripWww(requestHost.toLowerCase().split(':')[0])
  if (isHostOrSubdomain(host, own)) return null
  if (PAYMENT_PROVIDER_HOSTS.some(p => isHostOrSubdomain(host, p))) return null
  return host
}

/** Sanitised UTM marks and a foreign referrer host from one request; null when nothing usable. */
export const buildAttributionFromRequest = ({ searchParams, referer, requestHost }: {
  searchParams: URLSearchParams
  referer: string | null
  requestHost: string
}): Attribution | null => {
  const a: Attribution = {
    source: sanitizeSource(searchParams.get('utm_source')),
    medium: sanitizeMedium(searchParams.get('utm_medium')),
    campaign: sanitizeCampaign(searchParams.get('utm_campaign')),
    referrerHost: foreignReferrerHost(referer, requestHost),
  }
  return hasAnyField(a) ? a : null
}

/** `s=..&m=..&c=..&r=..`, null fields omitted. Values are already restricted to `[a-z0-9_.-]`. */
export const serializeAttribution = (a: Attribution): string =>
  FIELDS.flatMap(f => (a[f] === null ? [] : [`${KEYS[f]}=${a[f]}`])).join('&')

/** Parse and re-sanitise a cookie value; null when it is oversized or has no valid field. Never throws. */
export const parseAttribution = (value: string): Attribution | null => {
  if (value === '' || value.length > ATTRIBUTION_COOKIE_MAX_LENGTH) return null
  let params: URLSearchParams
  try {
    params = new URLSearchParams(value)
  } catch {
    return null
  }
  const a: Attribution = {
    source: sanitizeSource(params.get(KEYS.source)),
    medium: sanitizeMedium(params.get(KEYS.medium)),
    campaign: sanitizeCampaign(params.get(KEYS.campaign)),
    referrerHost: sanitizeReferrerHost(params.get(KEYS.referrerHost)),
  }
  return hasAnyField(a) ? a : null
}

/** The decoded `bw_src` value from a Cookie header, or null. */
const attributionCookieValue = (cookieHeader: string | null): string | null => {
  if (!cookieHeader) return null
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=')
    if (eq === -1 || part.slice(0, eq).trim() !== ATTRIBUTION_COOKIE_NAME) continue
    try {
      return decodeURIComponent(part.slice(eq + 1).trim())
    } catch {
      return null
    }
  }
  return null
}

/** Checkout side: the stored source, all fields null when the cookie is missing or bad. Never throws. */
export const readAttribution = (cookieHeader: string | null): Attribution => {
  const value = attributionCookieValue(cookieHeader)
  return (value === null ? null : parseAttribution(value)) ?? { ...EMPTY }
}

const isBot = (userAgent: string | null) => {
  const ua = (userAgent ?? '').toLowerCase()
  return ua === '' || BOT_USER_AGENT_MARKERS.some(m => ua.includes(m))
}

const isPrefetchOrRsc = (url: URL, headers: Headers) =>
  headers.has('next-router-prefetch') ||
  headers.has('rsc') ||
  url.searchParams.has(RSC_SEARCH_PARAM) ||
  (headers.get('purpose') ?? '').toLowerCase().includes(PREFETCH) ||
  (headers.get('sec-purpose') ?? '').toLowerCase().includes(PREFETCH)

const isExcludedPath = (pathname: string) =>
  pathname === ADMIN_PATH_PREFIX || pathname.startsWith(`${ADMIN_PATH_PREFIX}/`) || ASSET_PATH_PATTERN.test(pathname)

/**
 * Middleware side: the `bw_src` value to set for this request, or null to leave cookies alone.
 * First touch wins — a valid existing cookie is never rewritten; a broken one counts as absent.
 */
export const attributionCookieFor = ({ method, url, headers }: {
  method: string | undefined
  url: URL
  headers: Headers
}): string | null => {
  if (method !== 'GET') return null
  if (isExcludedPath(url.pathname) || isPrefetchOrRsc(url, headers) || isBot(headers.get('user-agent'))) return null

  const existing = attributionCookieValue(headers.get('cookie'))
  if (existing !== null && parseAttribution(existing) !== null) return null

  const a = buildAttributionFromRequest({
    searchParams: url.searchParams,
    referer: headers.get('referer'),
    requestHost: url.host,
  })
  if (!a) return null
  const value = serializeAttribution(a)
  return value.length > ATTRIBUTION_COOKIE_MAX_LENGTH ? null : value
}
