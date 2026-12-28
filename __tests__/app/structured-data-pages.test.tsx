import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render } from '@testing-library/react'

// seo-part-9, SC8: walk, expedition, FAQ and home pages render their JSON-LD.

const { walkFindFirst, faqFindMany, getExpeditionBySlug } = vi.hoisted(() => ({
  walkFindFirst: vi.fn(),
  faqFindMany: vi.fn(),
  getExpeditionBySlug: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({ prisma: { walk: { findFirst: walkFindFirst }, faq: { findMany: faqFindMany } } }))
vi.mock('@/lib/auth', () => ({ auth: vi.fn().mockResolvedValue(null) }))
vi.mock('@/lib/walks', () => ({ getActiveWalks: vi.fn(() => Promise.resolve([])) }))
vi.mock('@/lib/expeditions', () => ({
  getExpeditionBySlug,
  getExpeditionSeo: vi.fn(),
  getActiveExpeditions: vi.fn(() => Promise.resolve([])),
}))
vi.mock('next/navigation', () => ({ notFound: vi.fn(), useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} />
  ),
  getImageProps: ({ src, alt, width, height }: { src: string; alt: string; width: number; height: number }) =>
    ({ props: { src, srcSet: src, alt, width, height } }),
}))
vi.mock('@/lib/footer-birds', () => {
  const mobile = { src: '/hero-footer-birds/mobile-kingfisher.png', name: 'Kingfisher', width: 1052, height: 571 }
  const hero = {
    desktop: { src: '/hero-footer-birds/kingfisher.png', name: 'Kingfisher', width: 3165, height: 1672 },
    mobile,
    insetRight: false,
  }
  return { getHeroBird: vi.fn(() => hero), getFooterBird: vi.fn(() => mobile) }
})
// The event pages' visible sections are covered elsewhere; here only the JSON-LD matters.
vi.mock('@/components/walk/WalkHero', () => ({ WalkHero: () => null }))
vi.mock('@/components/walk/WalkAbout', () => ({ WalkAbout: () => null }))
vi.mock('@/components/private/PrivateHighlights', () => ({ PrivateHighlights: () => null }))
vi.mock('@/components/CertificateCTABand/CertificateCTABand', () => ({ CertificateCTABand: () => null }))
vi.mock('@/app/(site)/walks/[slug]/WalkCheckoutForm', () => ({ WalkCheckoutForm: () => null }))
vi.mock('@/components/expedition/ExpeditionContactForm', () => ({ ExpeditionContactForm: () => null }))
vi.mock('@/components/expedition/ExpeditionHero', () => ({ ExpeditionHero: () => null }))
vi.mock('@/components/expedition/ExpeditionBirds', () => ({ ExpeditionBirds: () => null }))
vi.mock('@/components/expedition/ExpeditionFaq', () => ({ ExpeditionFaq: () => null }))
vi.mock('@/components/expedition/ExpeditionGuides', () => ({ ExpeditionGuides: () => null }))
vi.mock('@/components/expedition/ExpeditionProgramme', () => ({ ExpeditionProgramme: () => null }))
vi.mock('@/components/expedition/ExpeditionPricing', () => ({ ExpeditionPricing: () => null }))
vi.mock('@/components/expedition/ExpeditionContactTrigger', () => ({ ExpeditionContactTrigger: () => null }))

import WalkPage from '@/app/(site)/walks/[slug]/page'
import ExpeditionPage from '@/app/(site)/expeditions/[slug]/page'
import FaqPage from '@/app/(site)/faq/page'
import HomePage from '@/app/(site)/page'

type JsonLdObject = Record<string, unknown>

const jsonLdOf = (container: HTMLElement): JsonLdObject[] =>
  [...container.querySelectorAll('script[type="application/ld+json"]')].map(s => JSON.parse(s.innerHTML))

const params = (slug: string) => ({ params: Promise.resolve({ slug }) })
const STARTS_AT = new Date('2027-04-12T05:00:00Z')
const COVER = 'https://storage.yandexcloud.net/bucket/walks/cover.jpg'

beforeEach(() => vi.clearAllMocks())

describe('walk page JSON-LD', () => {
  it('renders an Event for the walk with its offers', async () => {
    walkFindFirst.mockResolvedValue({
      id: 'walk-1',
      title: 'Птицы Царицына',
      subtitle: null,
      description: 'Смотрим уток.',
      startsAt: STARTS_AT,
      endsAt: null,
      priceKopecks: 150000,
      capacity: 10,
      coverPhotoUrl: COVER,
      coverPhotoCredit: null,
      coverPhotoAlt: null,
      guide: null,
      ticketTypes: [{ id: 1, name: 'Взрослый', priceKopecks: null, capacity: 10 }],
      _count: { tickets: 4 },
    })
    const { container } = render(await WalkPage(params('ptitsy-tsaritsyna')))
    const [event] = jsonLdOf(container)
    expect(event).toMatchObject({
      '@type': 'Event',
      name: 'Птицы Царицына',
      startDate: '2027-04-12T08:00:00+03:00',
      image: [COVER],
      offers: [expect.objectContaining({ name: 'Взрослый', price: '1500', availability: 'https://schema.org/InStock' })],
    })
    expect(String(event.url)).toMatch(/^https?:\/\/[^/]+\/walks\/ptitsy-tsaritsyna$/)
    expect(String(event.description)).toContain('Птицы Царицына')
  })
})

describe('expedition page JSON-LD', () => {
  it('renders an Event for the expedition', async () => {
    getExpeditionBySlug.mockResolvedValue({
      id: 'exp-1',
      slug: 'ptitsy-altaya',
      title: 'Птицы Алтая',
      description: 'Горы и степи.',
      startsAt: STARTS_AT,
      endsAt: null,
      totalSpots: 10,
      spotsLeft: 0,
      coverPhotoUrl: COVER,
      coverPhotoCredit: null,
      coverPhotoAlt: null,
      durationDays: null,
      difficulty: null,
      aboutTitle: null,
      aboutText: null,
      galleryItems: [],
      checklistItems: [],
      includedItems: [],
      excludedItems: [],
      guides: [],
      days: [],
      ticketTypes: [{ id: 1, name: 'Двухместный номер', priceKopecks: 15000000, capacity: 10, description: null }],
    })
    const { container } = render(await ExpeditionPage(params('ptitsy-altaya')))
    const [event] = jsonLdOf(container)
    expect(event).toMatchObject({
      '@type': 'Event',
      name: 'Птицы Алтая',
      location: { '@type': 'Place', name: 'Птицы Алтая' },
      offers: [expect.objectContaining({ price: '150000', availability: 'https://schema.org/SoldOut' })],
    })
    expect(String(event.url)).toMatch(/\/expeditions\/ptitsy-altaya$/)
  })
})

describe('FAQ page JSON-LD', () => {
  it('renders a FAQPage with the published items', async () => {
    faqFindMany.mockResolvedValue([
      { id: 5, question: 'Сколько человек в группе?', answer: 'Не более **15**.' },
    ])
    const { container } = render(await FaqPage())
    expect(jsonLdOf(container)).toEqual([
      expect.objectContaining({
        '@type': 'FAQPage',
        mainEntity: [expect.objectContaining({ name: 'Сколько человек в группе?' })],
      }),
    ])
  })

  it('renders no JSON-LD when nothing is published', async () => {
    faqFindMany.mockResolvedValue([])
    const { container } = render(await FaqPage())
    expect(jsonLdOf(container)).toEqual([])
  })
})

describe('home page JSON-LD', () => {
  it('renders the Organization', async () => {
    const { container } = render(await HomePage())
    expect(jsonLdOf(container)).toEqual([
      expect.objectContaining({ '@type': 'Organization', name: 'Birdwatching Moscow', email: 'info@birdwatching.moscow' }),
    ])
  })
})
