import { describe, it, expect, vi, beforeEach } from 'vitest'

// seo-part-10: the page of a finished or cancelled walk/expedition permanently redirects
// to its list; an unknown slug (or a draft or deleted event) still answers 404.

const { walkFindFirst, isFinishedWalk, getExpeditionBySlug, isFinishedExpedition, notFound, permanentRedirect } =
  vi.hoisted(() => ({
    walkFindFirst: vi.fn(),
    isFinishedWalk: vi.fn(),
    getExpeditionBySlug: vi.fn(),
    isFinishedExpedition: vi.fn(),
    // Like the real ones, both stop rendering by throwing.
    notFound: vi.fn(() => { throw new Error('NEXT_NOT_FOUND') }),
    permanentRedirect: vi.fn((path: string) => { throw new Error(`NEXT_REDIRECT ${path}`) }),
  }))

vi.mock('next/navigation', () => ({ notFound, permanentRedirect, useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/lib/prisma', () => ({ prisma: { walk: { findFirst: walkFindFirst } } }))
vi.mock('@/lib/auth', () => ({ auth: vi.fn().mockResolvedValue(null) }))
vi.mock('@/lib/walks', () => ({ isFinishedWalk }))
vi.mock('@/lib/expeditions', () => ({ getExpeditionBySlug, isFinishedExpedition, getExpeditionSeo: vi.fn() }))

import WalkPage from '@/app/(site)/walks/[slug]/page'
import ExpeditionPage from '@/app/(site)/expeditions/[slug]/page'

const params = (slug: string) => ({ params: Promise.resolve({ slug }) })

beforeEach(() => {
  vi.clearAllMocks()
  walkFindFirst.mockResolvedValue(null)
  getExpeditionBySlug.mockResolvedValue(null)
})

describe('walk page — finished or unknown walk', () => {
  it('permanently redirects a finished or cancelled walk to /walks', async () => {
    isFinishedWalk.mockResolvedValue(true)
    await expect(WalkPage(params('ptitsy-tsaritsyna'))).rejects.toThrow('NEXT_REDIRECT /walks')
    expect(isFinishedWalk).toHaveBeenCalledWith('ptitsy-tsaritsyna')
    expect(permanentRedirect).toHaveBeenCalledWith('/walks')
    expect(notFound).not.toHaveBeenCalled()
  })

  it('answers 404 for an unknown slug', async () => {
    isFinishedWalk.mockResolvedValue(false)
    await expect(WalkPage(params('net-takoy'))).rejects.toThrow('NEXT_NOT_FOUND')
    expect(permanentRedirect).not.toHaveBeenCalled()
  })
})

describe('expedition page — finished or unknown expedition', () => {
  it('permanently redirects a finished or cancelled expedition to /expeditions', async () => {
    isFinishedExpedition.mockResolvedValue(true)
    await expect(ExpeditionPage(params('ptitsy-altaya'))).rejects.toThrow('NEXT_REDIRECT /expeditions')
    expect(isFinishedExpedition).toHaveBeenCalledWith('ptitsy-altaya')
    expect(permanentRedirect).toHaveBeenCalledWith('/expeditions')
    expect(notFound).not.toHaveBeenCalled()
  })

  it('answers 404 for an unknown slug', async () => {
    isFinishedExpedition.mockResolvedValue(false)
    await expect(ExpeditionPage(params('net-takoy'))).rejects.toThrow('NEXT_NOT_FOUND')
    expect(permanentRedirect).not.toHaveBeenCalled()
  })
})
