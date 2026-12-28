import { toMoscowIsoString } from '@/lib/moscowTime'
import { SITE_NAME } from '@/utils/buildPageMetadata'
import { markdownToPlainText } from '@/utils/markdownToPlainText'
import { CONTACT_EMAIL, TELEGRAM_URL } from '@/utils/routes'

// JSON-LD (schema.org) for search engines. URLs must be absolute: metadataBase does not apply here.

const CONTEXT = 'https://schema.org'
const IN_STOCK = 'https://schema.org/InStock'
const SOLD_OUT = 'https://schema.org/SoldOut'
const KOPECKS_PER_RUBLE = 100
const LOGO_PATH = '/favicon.svg'
const MOSCOW = 'Москва'
const DEFAULT_OFFER_NAME = 'Билет'

type JsonLdObject = Record<string, unknown>

type Offer = {
  '@type': 'Offer'
  name: string
  price: string
  priceCurrency: 'RUB'
  url: string
  availability: string
}

const trimSlash = (url: string) => url.replace(/\/+$/, '')

/** A site path as the absolute URL JSON-LD needs. */
export const absoluteUrl = (siteUrl: string, path: string): string => `${trimSlash(siteUrl)}${path}`

/** Rubles as schema.org expects: «1500», «1500.5», «0». */
const rubles = (kopecks: number): string => String(kopecks / KOPECKS_PER_RUBLE)

const offer = (name: string, priceKopecks: number, url: string, soldOut: boolean): Offer => ({
  '@type': 'Offer',
  name,
  price: rubles(priceKopecks),
  priceCurrency: 'RUB',
  url,
  availability: soldOut ? SOLD_OUT : IN_STOCK,
})

const organizer = (siteUrl: string) => ({ '@type': 'Organization', name: SITE_NAME, url: trimSlash(siteUrl) })

type EventBase = {
  name: string
  description: string
  url: string
  startsAt: Date
  endsAt: Date | null
  image: string
  location: JsonLdObject
  siteUrl: string
  offers: Offer[]
}

const event = ({ name, description, url, startsAt, endsAt, image, location, siteUrl, offers }: EventBase): JsonLdObject => ({
  '@context': CONTEXT,
  '@type': 'Event',
  name,
  description,
  url,
  startDate: toMoscowIsoString(startsAt),
  ...(endsAt ? { endDate: toMoscowIsoString(endsAt) } : {}),
  eventStatus: 'https://schema.org/EventScheduled',
  eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
  location,
  image: [image],
  organizer: organizer(siteUrl),
  ...(offers.length > 0 ? { offers } : {}),
})

type WalkInput = {
  walk: {
    title: string
    startsAt: Date
    endsAt: Date | null
    coverPhotoUrl: string
    priceKopecks: number
    spotsLeft: number
    ticketTypes: { name: string; priceKopecks: number | null; capacity: number }[]
  }
  description: string
  url: string
  siteUrl: string
}

/** A walk: a scheduled event in Moscow, one offer per ticket type (sold out by the page's rule). */
export const buildWalkEventJsonLd = ({ walk, description, url, siteUrl }: WalkInput): JsonLdObject => {
  const walkSoldOut = walk.spotsLeft <= 0
  const offers = walk.ticketTypes.length > 0
    ? walk.ticketTypes.map(t => offer(t.name, t.priceKopecks ?? walk.priceKopecks, url, walkSoldOut || t.capacity === 0))
    : [offer(DEFAULT_OFFER_NAME, walk.priceKopecks, url, walkSoldOut)]

  return event({
    name: walk.title,
    description,
    url,
    startsAt: walk.startsAt,
    endsAt: walk.endsAt,
    image: walk.coverPhotoUrl,
    location: {
      '@type': 'Place',
      name: MOSCOW,
      address: { '@type': 'PostalAddress', addressLocality: MOSCOW, addressCountry: 'RU' },
    },
    siteUrl,
    offers,
  })
}

type ExpeditionInput = {
  expedition: {
    title: string
    startsAt: Date
    endsAt: Date | null
    coverPhotoUrl: string
    spotsLeft: number
    ticketTypes: { name: string; priceKopecks: number | null }[]
  }
  description: string
  url: string
  siteUrl: string
}

/** An expedition: no place field yet, so the place is named after the expedition; «по запросу» prices are skipped. */
export const buildExpeditionEventJsonLd = ({ expedition, description, url, siteUrl }: ExpeditionInput): JsonLdObject => {
  const soldOut = expedition.spotsLeft <= 0
  const offers = expedition.ticketTypes.flatMap(t =>
    t.priceKopecks === null ? [] : [offer(t.name, t.priceKopecks, url, soldOut)],
  )

  return event({
    name: expedition.title,
    description,
    url,
    startsAt: expedition.startsAt,
    endsAt: expedition.endsAt,
    image: expedition.coverPhotoUrl,
    location: { '@type': 'Place', name: expedition.title },
    siteUrl,
    offers,
  })
}

/** The FAQ page; null when nothing is published. */
export const buildFaqJsonLd = (items: { question: string; answer: string }[]): JsonLdObject | null =>
  items.length === 0
    ? null
    : {
        '@context': CONTEXT,
        '@type': 'FAQPage',
        mainEntity: items.map(({ question, answer }) => ({
          '@type': 'Question',
          name: question,
          acceptedAnswer: { '@type': 'Answer', text: markdownToPlainText(answer) },
        })),
      }

/** The organization behind the site, for the home page. */
export const buildOrganizationJsonLd = (siteUrl: string): JsonLdObject => {
  const url = trimSlash(siteUrl)
  return {
    '@context': CONTEXT,
    '@type': 'Organization',
    name: SITE_NAME,
    url,
    logo: `${url}${LOGO_PATH}`,
    email: CONTACT_EMAIL,
    sameAs: [TELEGRAM_URL],
  }
}
