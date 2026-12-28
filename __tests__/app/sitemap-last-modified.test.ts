import { describe, it, expect, vi } from 'vitest'

// seo-part-9, SC9: events report when they last changed, not when they were first published.

const { walkFindMany, expeditionFindMany } = vi.hoisted(() => ({
  walkFindMany: vi.fn(),
  expeditionFindMany: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: { walk: { findMany: walkFindMany }, expedition: { findMany: expeditionFindMany } },
}))

import sitemap from '@/app/sitemap'

const PUBLISHED = new Date('2026-11-01T10:00:00Z')
const UPDATED = new Date('2026-12-20T15:30:00Z')

describe('sitemap — lastModified of events', () => {
  it('selects updatedAt for walks and expeditions', async () => {
    walkFindMany.mockResolvedValue([])
    expeditionFindMany.mockResolvedValue([])
    await sitemap()
    for (const findMany of [walkFindMany, expeditionFindMany]) {
      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({ select: expect.objectContaining({ slug: true, updatedAt: true }) }),
      )
    }
  })

  it('uses updatedAt as lastModified', async () => {
    walkFindMany.mockResolvedValue([{ slug: 'ptitsy-tsaritsyna', publishedAt: PUBLISHED, updatedAt: UPDATED }])
    expeditionFindMany.mockResolvedValue([{ slug: 'ptitsy-altaya', publishedAt: PUBLISHED, updatedAt: UPDATED }])
    const entries = await sitemap()
    const walk = entries.find(e => e.url.endsWith('/walks/ptitsy-tsaritsyna'))
    const expedition = entries.find(e => e.url.endsWith('/expeditions/ptitsy-altaya'))
    expect(walk?.lastModified).toEqual(UPDATED)
    expect(expedition?.lastModified).toEqual(UPDATED)
  })
})
