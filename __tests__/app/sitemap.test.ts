import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({
  prisma: {
    walk: { findMany: vi.fn().mockResolvedValue([]) },
    expedition: { findMany: vi.fn().mockResolvedValue([]) },
  },
}))

import sitemap, * as sitemapModule from '@/app/sitemap'

describe('sitemap — private page', () => {
  it('lists /private instead of the old /private-events', async () => {
    const urls = (await sitemap()).map((entry) => entry.url)
    expect(urls).toContain('https://birdwatching.moscow/private')
    expect(urls).not.toContain('https://birdwatching.moscow/private-events')
  })

  it('lists /private-parks instead of the merged /private-walks', async () => {
    const urls = (await sitemap()).map((entry) => entry.url)
    expect(urls).toContain('https://birdwatching.moscow/private-parks')
    expect(urls).not.toContain('https://birdwatching.moscow/private-walks')
  })
})

describe('sitemap — public pages', () => {
  it.each(['/book', '/certificates'])('lists %s', async (path) => {
    const urls = (await sitemap()).map((entry) => entry.url)
    expect(urls).toContain(`https://birdwatching.moscow${path}`)
  })

  it.each(['/admin', '/cart', '/checkout', '/checkout/return', '/profile', '/login', '/register'])(
    'does not list non-public page %s',
    async (path) => {
      const urls = (await sitemap()).map((entry) => entry.url)
      expect(urls).not.toContain(`https://birdwatching.moscow${path}`)
    },
  )
})

describe('sitemap — rendering', () => {
  it('is rendered per request, so the build needs no database and new walks appear without a rebuild', () => {
    expect((sitemapModule as { dynamic?: string }).dynamic).toBe('force-dynamic')
  })
})
