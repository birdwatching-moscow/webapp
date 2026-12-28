import { describe, it, expect, vi, beforeEach } from 'vitest'

// seo-part-10: a slug that belonged to a finished (PAST) or cancelled event is recognised,
// so its page can redirect instead of answering 404.

const { walkFindFirst, expeditionFindFirst } = vi.hoisted(() => ({
  walkFindFirst: vi.fn(),
  expeditionFindFirst: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: { walk: { findFirst: walkFindFirst }, expedition: { findFirst: expeditionFindFirst } },
}))

import { isFinishedWalk } from '@/lib/walks'
import { isFinishedExpedition } from '@/lib/expeditions'

const FINISHED_QUERY = (slug: string) => ({
  where: { slug, status: { in: ['PAST', 'CANCELLED'] } },
  select: { id: true },
})

beforeEach(() => vi.clearAllMocks())

describe.each([
  ['isFinishedWalk', isFinishedWalk, walkFindFirst],
  ['isFinishedExpedition', isFinishedExpedition, expeditionFindFirst],
])('%s', (_name, isFinished, findFirst) => {
  it('looks the slug up among past and cancelled events only', async () => {
    findFirst.mockResolvedValue(null)
    await isFinished('ptitsy-tsaritsyna')
    expect(findFirst).toHaveBeenCalledWith(FINISHED_QUERY('ptitsy-tsaritsyna'))
  })

  it('is true when such an event exists', async () => {
    findFirst.mockResolvedValue({ id: 'e1' })
    await expect(isFinished('ptitsy-tsaritsyna')).resolves.toBe(true)
  })

  it('is false for an unknown slug', async () => {
    findFirst.mockResolvedValue(null)
    await expect(isFinished('net-takoy')).resolves.toBe(false)
  })
})
