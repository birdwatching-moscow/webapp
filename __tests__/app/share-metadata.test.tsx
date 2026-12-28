import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Metadata } from 'next'

// seo-part-8, SC5–8: every indexed page has a canonical URL and Open Graph tags;
// event pages share their own cover.

const { walkFindFirst, getExpeditionSeo } = vi.hoisted(() => ({
  walkFindFirst: vi.fn(),
  getExpeditionSeo: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({ prisma: { walk: { findFirst: walkFindFirst }, faq: { findMany: vi.fn() } } }))
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }))
vi.mock('@/lib/expeditions', () => ({
  getExpeditionSeo,
  getExpeditionBySlug: vi.fn(),
  getActiveExpeditions: vi.fn(),
}))
vi.mock('@/lib/walks', () => ({ getActiveWalks: vi.fn() }))
vi.mock('@/lib/team', () => ({ getTeamMembers: vi.fn(), getTeamMemberById: vi.fn() }))
vi.mock('@/lib/birdid', () => ({ getBirdIdPublic: vi.fn() }))
vi.mock('@/lib/api/requests', () => ({ submitContactRequest: vi.fn() }))
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null, status: 'unauthenticated' }) }))
vi.mock('@/components/ContactModal/ContactModal', () => ({ ContactModal: () => null }))
vi.mock('@/lib/footer-birds', () => ({ getHeroBird: vi.fn(), getFooterBird: vi.fn() }))

import { PAGE_TITLES } from '@/lib/seo/pageTitles'
import { PAGE_PATHS } from '@/lib/seo/pagePaths'
import { metadata as home } from '@/app/(site)/page'
import { metadata as walks } from '@/app/(site)/walks/page'
import { metadata as expeditions } from '@/app/(site)/expeditions/page'
import { metadata as birdid } from '@/app/(site)/birdid/page'
import { metadata as about } from '@/app/(site)/about/page'
import { metadata as faq } from '@/app/(site)/faq/page'
import { metadata as privatePage } from '@/app/(site)/private/page'
import { metadata as privateParks } from '@/app/(site)/private-parks/page'
import { metadata as privateConsultations } from '@/app/(site)/private-consultations/page'
import { metadata as privateLectures } from '@/app/(site)/private-lectures/page'
import { metadata as certificates } from '@/app/(site)/certificates/page'
import { metadata as book } from '@/app/(site)/book/page'
import { metadata as media } from '@/app/(site)/media/page'
import { metadata as partners } from '@/app/(site)/partners/page'
import { metadata as oferta } from '@/app/(site)/oferta/page'
import { generateMetadata as walkMetadata } from '@/app/(site)/walks/[slug]/page'
import { generateMetadata as expeditionMetadata } from '@/app/(site)/expeditions/[slug]/page'

type PageKey = keyof typeof PAGE_TITLES
type OgImage = { url: string; alt?: string }

const EXPECTED_PATHS: Record<PageKey, string> = {
  home: '/',
  walks: '/walks',
  expeditions: '/expeditions',
  birdid: '/birdid',
  about: '/about',
  faq: '/faq',
  private: '/private',
  privateParks: '/private-parks',
  privateConsultations: '/private-consultations',
  privateLectures: '/private-lectures',
  certificates: '/certificates',
  book: '/book',
  media: '/media',
  partners: '/partners',
  oferta: '/oferta',
}

const PAGE_METADATA: Record<PageKey, Metadata> = {
  home, walks, expeditions, birdid, about, faq,
  private: privatePage, privateParks, privateConsultations, privateLectures,
  certificates, book, media, partners, oferta,
}

const firstImage = (meta: Metadata): OgImage => {
  const images = meta.openGraph?.images
  const list = Array.isArray(images) ? images : [images]
  return list[0] as OgImage
}

const params = (slug: string) => ({ params: Promise.resolve({ slug }) })
const STARTS_AT = new Date('2027-04-12T05:00:00Z')
const COVER = 'https://storage.yandexcloud.net/bucket/walks/cover.jpg'

describe('static pages: canonical and Open Graph', () => {
  it('PAGE_PATHS covers every page that has an SEO title', () => {
    expect(PAGE_PATHS).toEqual(EXPECTED_PATHS)
  })

  it.each(Object.entries(EXPECTED_PATHS))('%s has canonical %s', (key, path) => {
    expect(PAGE_METADATA[key as PageKey].alternates?.canonical).toBe(path)
  })

  it.each(Object.keys(EXPECTED_PATHS))('%s shares its own title, path and the default image', (key) => {
    const meta = PAGE_METADATA[key as PageKey]
    expect(meta.openGraph?.title).toBe(PAGE_TITLES[key as PageKey])
    expect(meta.openGraph).toMatchObject({ url: EXPECTED_PATHS[key as PageKey] })
    expect(firstImage(meta).url).toBe('/og/default.jpg')
  })
})

describe('walk page: canonical and Open Graph', () => {
  beforeEach(() => walkFindFirst.mockReset())

  it('uses the walk path, its cover and «Что на фото»', async () => {
    walkFindFirst.mockResolvedValue({
      title: 'Птицы Царицына',
      startsAt: STARTS_AT,
      coverPhotoUrl: COVER,
      coverPhotoAlt: 'Зимородок сидит на ветке над водой',
    })
    const meta = await walkMetadata(params('ptitsy-tsaritsyna'))
    expect(meta.alternates?.canonical).toBe('/walks/ptitsy-tsaritsyna')
    expect(meta.openGraph).toMatchObject({ url: '/walks/ptitsy-tsaritsyna', title: 'Птицы Царицына | Birdwatching Moscow' })
    expect(firstImage(meta)).toEqual({ url: COVER, alt: 'Зимородок сидит на ветке над водой' })
  })

  it('falls back to the title as the image alt', async () => {
    walkFindFirst.mockResolvedValue({ title: 'Птицы Царицына', startsAt: STARTS_AT, coverPhotoUrl: COVER, coverPhotoAlt: null })
    const meta = await walkMetadata(params('ptitsy-tsaritsyna'))
    expect(firstImage(meta)).toEqual({ url: COVER, alt: 'Птицы Царицына' })
  })

  it('selects the cover fields', async () => {
    walkFindFirst.mockResolvedValue(null)
    await walkMetadata(params('t'))
    expect(walkFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({ coverPhotoUrl: true, coverPhotoAlt: true }),
      }),
    )
  })

  it('sets no canonical and no Open Graph when the walk is not found', async () => {
    walkFindFirst.mockResolvedValue(null)
    const meta = await walkMetadata(params('t'))
    expect(meta.alternates).toBeUndefined()
    expect(meta.openGraph).toBeUndefined()
  })
})

describe('expedition page: canonical and Open Graph', () => {
  beforeEach(() => getExpeditionSeo.mockReset())

  it('uses the expedition path, its cover and «Что на фото»', async () => {
    getExpeditionSeo.mockResolvedValue({
      title: 'Птицы Алтая',
      startsAt: STARTS_AT,
      endsAt: null,
      coverPhotoUrl: COVER,
      coverPhotoAlt: 'Горный дупель на камне',
    })
    const meta = await expeditionMetadata(params('ptitsy-altaya'))
    expect(meta.alternates?.canonical).toBe('/expeditions/ptitsy-altaya')
    expect(meta.openGraph).toMatchObject({ url: '/expeditions/ptitsy-altaya', title: 'Птицы Алтая | Birdwatching Moscow' })
    expect(firstImage(meta)).toEqual({ url: COVER, alt: 'Горный дупель на камне' })
  })

  it('falls back to the title as the image alt', async () => {
    getExpeditionSeo.mockResolvedValue({ title: 'Птицы Алтая', startsAt: STARTS_AT, endsAt: null, coverPhotoUrl: COVER, coverPhotoAlt: '  ' })
    const meta = await expeditionMetadata(params('ptitsy-altaya'))
    expect(firstImage(meta)).toEqual({ url: COVER, alt: 'Птицы Алтая' })
  })

  it('sets no canonical and no Open Graph when the expedition is not found', async () => {
    getExpeditionSeo.mockResolvedValue(null)
    const meta = await expeditionMetadata(params('none'))
    expect(meta.alternates).toBeUndefined()
    expect(meta.openGraph).toBeUndefined()
  })
})
