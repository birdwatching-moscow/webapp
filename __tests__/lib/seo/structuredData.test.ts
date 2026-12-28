import { describe, it, expect } from 'vitest'
import {
  buildWalkEventJsonLd,
  buildExpeditionEventJsonLd,
  buildFaqJsonLd,
  buildOrganizationJsonLd,
} from '@/lib/seo/structuredData'

// seo-part-9, SC2–5 and SC7: JSON-LD for walks, expeditions, the FAQ and the organization.

const SITE = 'https://birdwatching.moscow'
const URL_WALK = `${SITE}/walks/ptitsy-tsaritsyna`
const URL_EXPEDITION = `${SITE}/expeditions/ptitsy-altaya`
const COVER = 'https://storage.yandexcloud.net/bucket/walks/cover.jpg'
// 12 April 2027, 08:00 and 10:30 Moscow time
const STARTS_AT = new Date('2027-04-12T05:00:00Z')
const ENDS_AT = new Date('2027-04-12T07:30:00Z')

type Offer = { '@type': string; name?: string; price: string; priceCurrency: string; url: string; availability: string }

const IN_STOCK = 'https://schema.org/InStock'
const SOLD_OUT = 'https://schema.org/SoldOut'

const walk = (overrides: Partial<Parameters<typeof buildWalkEventJsonLd>[0]['walk']> = {}) => ({
  title: 'Птицы Царицына',
  startsAt: STARTS_AT,
  endsAt: ENDS_AT,
  coverPhotoUrl: COVER,
  priceKopecks: 150000,
  spotsLeft: 5,
  ticketTypes: [
    { name: 'Взрослый', priceKopecks: 150000, capacity: 10 },
    { name: 'Детский', priceKopecks: null, capacity: 5 },
  ],
  ...overrides,
})

const walkJsonLd = (overrides: Partial<Parameters<typeof buildWalkEventJsonLd>[0]['walk']> = {}) =>
  buildWalkEventJsonLd({ walk: walk(overrides), description: 'Описание прогулки', url: URL_WALK, siteUrl: SITE })

const offersOf = (data: { offers?: unknown }) => data.offers as Offer[]

describe('buildWalkEventJsonLd', () => {
  it('describes the walk as a scheduled offline event in Moscow', () => {
    expect(walkJsonLd()).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'Event',
      name: 'Птицы Царицына',
      description: 'Описание прогулки',
      url: URL_WALK,
      startDate: '2027-04-12T08:00:00+03:00',
      endDate: '2027-04-12T10:30:00+03:00',
      eventStatus: 'https://schema.org/EventScheduled',
      eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
      location: {
        '@type': 'Place',
        name: 'Москва',
        address: { '@type': 'PostalAddress', addressLocality: 'Москва', addressCountry: 'RU' },
      },
      image: [COVER],
      organizer: { '@type': 'Organization', name: 'Birdwatching Moscow', url: SITE },
    })
  })

  it('leaves out endDate when the walk has no end time', () => {
    expect(walkJsonLd({ endsAt: null })).not.toHaveProperty('endDate')
  })

  it('has one offer per ticket type, in rubles, using the walk price when a type has none', () => {
    expect(offersOf(walkJsonLd())).toEqual([
      { '@type': 'Offer', name: 'Взрослый', price: '1500', priceCurrency: 'RUB', url: URL_WALK, availability: IN_STOCK },
      { '@type': 'Offer', name: 'Детский', price: '1500', priceCurrency: 'RUB', url: URL_WALK, availability: IN_STOCK },
    ])
  })

  it.each([
    [0, '0'],
    [150050, '1500.5'],
    [99, '0.99'],
  ])('writes %i kopecks as %s rubles', (kopecks, rubles) => {
    const [offer] = offersOf(walkJsonLd({ ticketTypes: [{ name: 'Взрослый', priceKopecks: kopecks, capacity: 10 }] }))
    expect(offer.price).toBe(rubles)
  })

  it('has a single offer at the walk price when there are no ticket types', () => {
    const offers = offersOf(walkJsonLd({ ticketTypes: [], priceKopecks: 120000 }))
    expect(offers).toHaveLength(1)
    expect(offers[0]).toMatchObject({ price: '1200', priceCurrency: 'RUB', url: URL_WALK, availability: IN_STOCK })
  })

  it('marks every offer sold out when the walk has no spots left', () => {
    const offers = offersOf(walkJsonLd({ spotsLeft: 0 }))
    expect(offers.map(o => o.availability)).toEqual([SOLD_OUT, SOLD_OUT])
  })

  it('marks a ticket type with capacity 0 sold out', () => {
    const offers = offersOf(walkJsonLd({
      ticketTypes: [
        { name: 'Взрослый', priceKopecks: 150000, capacity: 0 },
        { name: 'Детский', priceKopecks: 50000, capacity: 5 },
      ],
    }))
    expect(offers.map(o => o.availability)).toEqual([SOLD_OUT, IN_STOCK])
  })
})

const expedition = (overrides: Partial<Parameters<typeof buildExpeditionEventJsonLd>[0]['expedition']> = {}) => ({
  title: 'Птицы Алтая',
  startsAt: STARTS_AT,
  endsAt: new Date('2027-04-20T05:00:00Z'),
  coverPhotoUrl: COVER,
  spotsLeft: 3,
  ticketTypes: [
    { name: 'Двухместный номер', priceKopecks: 15000000 },
    { name: 'Одноместный номер', priceKopecks: null },
  ],
  ...overrides,
})

const expeditionJsonLd = (overrides: Partial<Parameters<typeof buildExpeditionEventJsonLd>[0]['expedition']> = {}) =>
  buildExpeditionEventJsonLd({
    expedition: expedition(overrides),
    description: 'Описание экспедиции',
    url: URL_EXPEDITION,
    siteUrl: SITE,
  })

describe('buildExpeditionEventJsonLd', () => {
  it('describes the expedition as an event named after its title, with no address', () => {
    const data = expeditionJsonLd()
    expect(data).toMatchObject({
      '@type': 'Event',
      name: 'Птицы Алтая',
      description: 'Описание экспедиции',
      url: URL_EXPEDITION,
      startDate: '2027-04-12T08:00:00+03:00',
      endDate: '2027-04-20T08:00:00+03:00',
      location: { '@type': 'Place', name: 'Птицы Алтая' },
      image: [COVER],
      organizer: { '@type': 'Organization', name: 'Birdwatching Moscow', url: SITE },
    })
    expect(data.location).not.toHaveProperty('address')
  })

  it('has offers only for priced ticket types', () => {
    expect(offersOf(expeditionJsonLd())).toEqual([
      { '@type': 'Offer', name: 'Двухместный номер', price: '150000', priceCurrency: 'RUB', url: URL_EXPEDITION, availability: IN_STOCK },
    ])
  })

  it('has no offers key when no ticket type is priced', () => {
    expect(expeditionJsonLd({ ticketTypes: [{ name: 'По запросу', priceKopecks: null }] })).not.toHaveProperty('offers')
    expect(expeditionJsonLd({ ticketTypes: [] })).not.toHaveProperty('offers')
  })

  it('marks offers sold out when no spots are left', () => {
    expect(offersOf(expeditionJsonLd({ spotsLeft: 0 }))[0].availability).toBe(SOLD_OUT)
  })
})

describe('buildFaqJsonLd', () => {
  it('maps items in order to questions with plain-text answers', () => {
    expect(buildFaqJsonLd([
      { question: 'Сколько человек в группе?', answer: 'Не более **15**.' },
      { question: 'Где купить бинокль?', answer: 'Смотрите [подборку](https://example.com/binoculars).' },
    ])).toEqual({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        { '@type': 'Question', name: 'Сколько человек в группе?', acceptedAnswer: { '@type': 'Answer', text: 'Не более 15.' } },
        { '@type': 'Question', name: 'Где купить бинокль?', acceptedAnswer: { '@type': 'Answer', text: 'Смотрите подборку.' } },
      ],
    })
  })

  it('returns null when there are no items', () => {
    expect(buildFaqJsonLd([])).toBeNull()
  })
})

describe('buildOrganizationJsonLd', () => {
  it('describes Birdwatching Moscow with absolute URLs, email and the Telegram channel', () => {
    expect(buildOrganizationJsonLd(SITE)).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'Birdwatching Moscow',
      url: SITE,
      logo: `${SITE}/favicon.svg`,
      email: 'info@birdwatching.moscow',
      sameAs: ['https://t.me/birdwatching_moscow'],
    })
  })

  it('does not double the slash when the site URL ends with one', () => {
    expect(buildOrganizationJsonLd(`${SITE}/`)).toMatchObject({ url: SITE, logo: `${SITE}/favicon.svg` })
  })
})
