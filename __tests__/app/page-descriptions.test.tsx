import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Metadata } from 'next'

// seo-part-2: every indexed page has its own meta description of 120–160 characters.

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
import {
  PAGE_DESCRIPTIONS,
  MIN_DESCRIPTION_LENGTH,
  MAX_DESCRIPTION_LENGTH,
} from '@/lib/seo/pageDescriptions'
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

const length = (s: string) => [...s].length

const APPROVED: Record<PageKey, string> = {
  home: 'Бёрдвотчинг в Москве: прогулки за птицами с орнитологами каждые выходные, экспедиции по России и миру, курс BirdID. Помогаем природе через образование.',
  walks: 'Прогулки за птицами в Москве каждые выходные: 1,5–2 часа по паркам с гидом-орнитологом. Подходит новичкам, бинокль одолжим. Выберите дату и купите билет.',
  expeditions: 'Экспедиции за птицами по России и миру: заповедники, горы и побережья. Группы до 12 человек, гиды — орнитологи с полевым опытом. Выберите маршрут.',
  birdid: 'BirdID — университетский курс по определению птиц по виду и голосу. Полевые занятия по выходным в Москве и Подмосковье, экзамен и сертификат.',
  about: 'Birdwatching Moscow — команда орнитологов и бёрдвотчеров. Водим прогулки за птицами в Москве, экспедиции, читаем лекции и делаем подкаст «Витю видел?».',
  faq: 'Ответы на частые вопросы о бёрдвотчинге: как записаться на прогулку, что взять с собой, где взять бинокль и что делать, если не сможете прийти.',
  private: 'Частные прогулки за птицами для вашей компании, лекции о птицах и консультации орнитологов. Подберём формат под запрос: для семьи, школы или компании.',
  privateParks: 'Частная прогулка с гидом-орнитологом в парках Москвы и Подмосковья для вашей компании. Подберём локацию по сезону, дату и маршрут. Стоимость и запись.',
  privateConsultations: 'Консультации орнитологов и опытных бёрдвотчеров: спланируем birdwatching-путешествие, сделаем территорию привлекательнее для птиц, поможем с проектом.',
  privateLectures: 'Лекции о птицах, бёрдвотчинге и городской природе для компаний, школ, библиотек и музеев. Подберём тему и формат под вашу аудиторию. Оставьте заявку.',
  certificates: 'Подарочный сертификат на бёрдвотчинг: прогулки за птицами, частные события или экспедиции. Номинал от 1000 до 15 000 ₽, действует 1 год. Пришлём за 24 часа.',
  book: 'Книга «В том дереве слева» орнитолога Вероники Самоцкой — как начать наблюдать за птицами в городе. Читайте фрагменты, выход ожидается в 2027 году.',
  media: 'Бёрдвотчинг в СМИ: статьи, интервью и подборки о Birdwatching Moscow и наблюдении за птицами в Москве, публикации в научно-популярных журналах.',
  partners: 'Друзья и партнёры Birdwatching Moscow: биофак МГУ, Союз охраны птиц России, заповедники, Парк Горького, Leica и другие, с кем мы помогаем птицам.',
  oferta: 'Публичная оферта Birdwatching Moscow: условия покупки билетов на прогулки за птицами, экспедиции и курс BirdID, порядок оплаты, возврата и участия.',
}

const PAGE_METADATA: Record<PageKey, Metadata> = {
  home, walks, expeditions, birdid, about, faq,
  private: privatePage, privateParks, privateConsultations, privateLectures,
  certificates, book, media, partners, oferta,
}

describe('static page descriptions', () => {
  it('limits are 120–160 characters', () => {
    expect(MIN_DESCRIPTION_LENGTH).toBe(120)
    expect(MAX_DESCRIPTION_LENGTH).toBe(160)
  })

  it('covers every page that has an SEO title', () => {
    expect(Object.keys(PAGE_DESCRIPTIONS).sort()).toEqual(Object.keys(PAGE_TITLES).sort())
  })

  it.each(Object.entries(APPROVED))('%s has the approved description', (key, text) => {
    expect(PAGE_DESCRIPTIONS[key as PageKey]).toBe(text)
  })

  it.each(Object.entries(APPROVED))('%s is 120–160 characters', (_key, text) => {
    expect(length(text)).toBeGreaterThanOrEqual(120)
    expect(length(text)).toBeLessThanOrEqual(160)
  })

  it('no two pages share a description', () => {
    const values = Object.values(PAGE_DESCRIPTIONS)
    expect(new Set(values).size).toBe(values.length)
  })

  it.each(Object.keys(APPROVED))('%s page sets its own description in metadata', (key) => {
    expect(PAGE_METADATA[key as PageKey].description).toBe(APPROVED[key as PageKey])
  })
})

const params = (slug: string) => ({ params: Promise.resolve({ slug }) })
// 12 April 2027, 08:00 Moscow time
const APRIL_12 = new Date('2027-04-12T05:00:00Z')
const APRIL_19 = new Date('2027-04-19T05:00:00Z')
const LONG_TITLE =
  'Весенняя прогулка по Кузьминкам и Люблинскому парку с поиском дятлов, сов и первых перелётных птиц, а также уток на прудах'

const expectInRange = (description: Metadata['description']) => {
  const text = String(description)
  expect(length(text)).toBeGreaterThanOrEqual(120)
  expect(length(text)).toBeLessThanOrEqual(160)
  return text
}

describe('walk page description', () => {
  beforeEach(() => walkFindFirst.mockReset())

  it('is built from the walk title and date', async () => {
    walkFindFirst.mockResolvedValue({ title: 'Птицы Царицына', startsAt: APRIL_12 })
    const { description } = await walkMetadata(params('t'))
    expect(description).toBe(
      'Птицы Царицына, 12 апреля — прогулка за птицами в Москве с гидом-орнитологом. Подходит новичкам, бинокль одолжим. Купите билет онлайн.',
    )
    expectInRange(description)
  })

  it('cuts a long walk title at a word so the description stays within 160', async () => {
    walkFindFirst.mockResolvedValue({ title: LONG_TITLE, startsAt: APRIL_12 })
    const text = expectInRange((await walkMetadata(params('t'))).description)
    expect(text.startsWith('Весенняя прогулка по Кузьминкам')).toBe(true)
    expect(text).toContain('…, 12 апреля — прогулка за птицами в Москве')
  })

  it('two walks get different descriptions', async () => {
    walkFindFirst.mockResolvedValueOnce({ title: 'Птицы Царицына', startsAt: APRIL_12 })
    walkFindFirst.mockResolvedValueOnce({ title: 'Птицы Коломенского', startsAt: APRIL_12 })
    const a = (await walkMetadata(params('a'))).description
    const b = (await walkMetadata(params('b'))).description
    expect(a).not.toBe(b)
  })

  it('sets no description when the walk is not found', async () => {
    walkFindFirst.mockResolvedValue(null)
    expect((await walkMetadata(params('t'))).description).toBeUndefined()
  })
})

describe('expedition page description', () => {
  beforeEach(() => getExpeditionSeo.mockReset())

  it('is built from the expedition title and dates', async () => {
    getExpeditionSeo.mockResolvedValue({ title: 'Птицы Алтая', startsAt: APRIL_12, endsAt: APRIL_19 })
    const { description } = await expeditionMetadata(params('altai'))
    expect(description).toBe(
      'Птицы Алтая, 12–19 апреля 2027 — экспедиция за птицами с орнитологами: небольшая группа, программа по дням, что входит в цену и бронирование места.',
    )
    expectInRange(description)
  })

  it('cuts a long expedition title so the description stays within 160', async () => {
    getExpeditionSeo.mockResolvedValue({ title: LONG_TITLE, startsAt: APRIL_12, endsAt: null })
    const text = expectInRange((await expeditionMetadata(params('long'))).description)
    expect(text.startsWith('Весенняя прогулка')).toBe(true)
  })

  it('sets no description when the expedition is not found', async () => {
    getExpeditionSeo.mockResolvedValue(null)
    expect((await expeditionMetadata(params('none'))).description).toBeUndefined()
  })
})
