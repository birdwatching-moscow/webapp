import { describe, it, expect, vi } from 'vitest'

// seo-part-8, SC7: the expedition SEO query selects the cover for the share preview.

const { findFirst } = vi.hoisted(() => ({ findFirst: vi.fn() }))

vi.mock('@/lib/prisma', () => ({ prisma: { expedition: { findFirst } } }))

import { getExpeditionSeo } from '@/lib/expeditions'

describe('getExpeditionSeo', () => {
  it('selects the cover URL and «Что на фото» of an active expedition', async () => {
    findFirst.mockResolvedValue(null)
    await getExpeditionSeo('ptitsy-altaya')
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ slug: 'ptitsy-altaya', status: 'ACTIVE' }),
        select: expect.objectContaining({ title: true, coverPhotoUrl: true, coverPhotoAlt: true }),
      }),
    )
  })
})
