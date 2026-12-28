import { describe, it, expect, vi, afterEach } from 'vitest'
import type { MetadataRoute } from 'next'

const PROD_URL = 'https://birdwatching.moscow'

const loadRobots = async (appUrl: string): Promise<MetadataRoute.Robots> => {
  vi.stubEnv('APP_URL', appUrl)
  vi.resetModules()
  const { default: robots } = await import('@/app/robots')
  return robots()
}

const prodDisallow = async (): Promise<string[]> => {
  const { rules } = await loadRobots(PROD_URL)
  const rule = Array.isArray(rules) ? rules[0] : rules
  const disallow = rule.disallow ?? []
  return Array.isArray(disallow) ? disallow : [disallow]
}

/** Mirrors how crawlers match a Disallow rule: a plain path-prefix match. */
const isBlocked = (disallow: string[], path: string): boolean =>
  disallow.some((prefix) => path.startsWith(prefix))

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('robots — non-production', () => {
  it('blocks the whole site on staging', async () => {
    const { rules } = await loadRobots('https://staging.birdwatching.moscow')
    expect(rules).toEqual({ userAgent: '*', disallow: '/' })
  })
})

describe('robots — production', () => {
  it.each([
    '/admin',
    '/admin/orders',
    '/cart',
    '/cart/items',
    '/checkout',
    '/checkout/return',
    '/api/orders',
    '/tickets/abc123',
    '/profile',
    '/login',
    '/register',
    '/dev/robokassa/1',
  ])('keeps bots out of %s', async (path) => {
    expect(isBlocked(await prodDisallow(), path)).toBe(true)
  })

  it.each([
    '/',
    '/walks',
    '/walks/some-walk',
    '/expeditions/some-expedition',
    '/certificates',
    '/book',
    '/private',
    '/oferta',
  ])('lets bots crawl public page %s', async (path) => {
    expect(isBlocked(await prodDisallow(), path)).toBe(false)
  })

  it('does not reveal the hidden reset-password path', async () => {
    const disallow = await prodDisallow()
    expect(disallow.some((path) => path.includes('reset-password'))).toBe(false)
  })

  it('points to the production sitemap', async () => {
    const { sitemap } = await loadRobots(PROD_URL)
    expect(sitemap).toBe(`${PROD_URL}/sitemap.xml`)
  })
})
