import { describe, it, expect, vi, beforeEach } from 'vitest'

const { walkFindFirst, getExpeditionSeo } = vi.hoisted(() => ({
  walkFindFirst: vi.fn(),
  getExpeditionSeo: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({ prisma: { walk: { findFirst: walkFindFirst } } }))
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }))
vi.mock('@/lib/expeditions', () => ({
  getExpeditionSeo,
  getExpeditionBySlug: vi.fn(),
}))

import { PAGE_TITLES } from '@/lib/seo/pageTitles'
import { MAX_TITLE_LENGTH } from '@/utils/buildPageTitle'
import { generateMetadata as walkMetadata } from '@/app/(site)/walks/[slug]/page'
import { generateMetadata as expeditionMetadata } from '@/app/(site)/expeditions/[slug]/page'

const length = (s: string) => [...s].length

const EXPECTED: Record<keyof typeof PAGE_TITLES, string> = {
  home: 'Бёрдвотчинг в Москве: прогулки и экспедиции за птицами',
  walks: 'Прогулки за птицами в Москве | Birdwatching Moscow',
  expeditions: 'Экспедиции за птицами по России и миру | Birdwatching Moscow',
  birdid: 'BirdID — курс по определению птиц | Birdwatching Moscow',
  about: 'О проекте: бёрдвотчинг в Москве | Birdwatching Moscow',
  faq: 'Вопросы и ответы о бёрдвотчинге | Birdwatching Moscow',
  private: 'Частные прогулки и лекции о птицах | Birdwatching Moscow',
  privateParks: 'Прогулки с гидом в парках Москвы | Birdwatching Moscow',
  privateConsultations: 'Консультации орнитологов | Birdwatching Moscow',
  privateLectures: 'Лекции о птицах и бёрдвотчинге | Birdwatching Moscow',
  certificates: 'Подарочный сертификат на бёрдвотчинг | Birdwatching Moscow',
  book: 'Книга «В том дереве слева» | Birdwatching Moscow',
  media: 'Бёрдвотчинг в СМИ и материалы | Birdwatching Moscow',
  partners: 'Партнёры проекта | Birdwatching Moscow',
  oferta: 'Публичная оферта | Birdwatching Moscow',
}

const params = (slug: string) => ({ params: Promise.resolve({ slug }) })
const STARTS_AT = new Date('2027-04-12T05:00:00Z')
const LONG_TITLE = 'Весенняя прогулка по Кузьминкам и Люблинскому парку с поиском дятлов, сов и первых перелётных птиц'

describe('static page titles', () => {
  it.each(Object.entries(EXPECTED))('%s has the approved title', (key, expected) => {
    expect(PAGE_TITLES[key as keyof typeof PAGE_TITLES]).toBe(expected)
  })

  it('every title is at most 60 characters', () => {
    for (const title of Object.values(PAGE_TITLES)) {
      expect(length(title)).toBeLessThanOrEqual(MAX_TITLE_LENGTH)
    }
  })
})

describe('walk page title', () => {
  beforeEach(() => walkFindFirst.mockReset())

  it('uses the walk title with the brand when it fits', async () => {
    walkFindFirst.mockResolvedValue({ title: 'Птицы Царицына', startsAt: STARTS_AT })
    expect((await walkMetadata(params('t'))).title).toBe('Птицы Царицына | Birdwatching Moscow')
  })

  it('keeps a long walk title within 60 characters', async () => {
    walkFindFirst.mockResolvedValue({ title: LONG_TITLE, startsAt: STARTS_AT })
    const { title } = await walkMetadata(params('t'))
    expect(length(String(title))).toBeLessThanOrEqual(MAX_TITLE_LENGTH)
    expect(String(title).startsWith('Весенняя прогулка')).toBe(true)
  })

  it('falls back when the walk is not found', async () => {
    walkFindFirst.mockResolvedValue(null)
    expect((await walkMetadata(params('t'))).title).toBe('Прогулка | Birdwatching Moscow')
  })
})

describe('expedition page title', () => {
  beforeEach(() => getExpeditionSeo.mockReset())

  it('uses the expedition title with the brand when it fits', async () => {
    getExpeditionSeo.mockResolvedValue({ title: 'Птицы Алтая', startsAt: STARTS_AT, endsAt: null })
    expect((await expeditionMetadata(params('altai'))).title).toBe('Птицы Алтая | Birdwatching Moscow')
  })

  it('keeps a long expedition title within 60 characters', async () => {
    getExpeditionSeo.mockResolvedValue({ title: LONG_TITLE, startsAt: STARTS_AT, endsAt: null })
    const { title } = await expeditionMetadata(params('long'))
    expect(length(String(title))).toBeLessThanOrEqual(MAX_TITLE_LENGTH)
  })

  it('falls back when the expedition is not found', async () => {
    getExpeditionSeo.mockResolvedValue(null)
    expect((await expeditionMetadata(params('none'))).title).toBe('Экспедиция | Birdwatching Moscow')
  })
})
