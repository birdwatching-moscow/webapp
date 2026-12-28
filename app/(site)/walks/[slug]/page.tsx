import { notFound, permanentRedirect } from 'next/navigation'
import { isFinishedWalk } from '@/lib/walks'
import type { Metadata } from 'next'
import { prisma } from '@/lib/prisma'
import { EventStatus } from '@/generated/prisma/client'
import { SORT_ASC } from '@/lib/constants'
import { NoticeBanner } from '@/components/NoticeBanner/NoticeBanner'
import { PrivateHighlights, type PrivateHighlight } from '@/components/private/PrivateHighlights'
import { WalkHero } from '@/components/walk/WalkHero'
import { WalkAbout } from '@/components/walk/WalkAbout'
import { CertificateCTABand } from '@/components/CertificateCTABand/CertificateCTABand'
import { WalkCheckoutForm } from './WalkCheckoutForm'
import { ROUTES } from '@/utils/routes'
import { buildPageTitle } from '@/utils/buildPageTitle'
import { WALK_FALLBACK_TITLE } from '@/lib/seo/pageTitles'
import { WALK_DESCRIPTION_TAIL } from '@/lib/seo/pageDescriptions'
import { buildEventDescription } from '@/utils/buildEventDescription'
import { buildPageMetadata } from '@/utils/buildPageMetadata'
import { coverAlt } from '@/utils/coverAlt'
import { formatDayMonth } from '@/utils/formatWalkDate'
import { env } from '@/lib/env'
import { JsonLd } from '@/components/JsonLd/JsonLd'
import { absoluteUrl, buildWalkEventJsonLd } from '@/lib/seo/structuredData'
import styles from './walk.module.css'

interface Props {
  params: Promise<{ slug: string }>
}

const WALK_HIGHLIGHTS: readonly PrivateHighlight[] = [
  {
    title: 'Что взять с собой',
    description: 'Бинокль или фотоаппарат для наблюдений, воду и удобную обувь. Если у вас нет бинокля — мы можем одолжить.',
  },
  {
    title: 'Одежда по погоде',
    description: 'Прогулки проходят на открытом воздухе в любую погоду, поэтому оденьтесь по сезону.',
  },
  {
    title: 'Сложность маршрута',
    description: '2–3 часа пешей прогулки по ровной поверхности. Доступно для детей от 5 лет.',
  },
  {
    title: 'Место встречи',
    description: 'Точная точка встречи будет указана в письме после покупки билета.',
  },
  {
    title: 'Птицы не гарантированы',
    description: 'Мы не можем гарантировать встречу с конкретными видами — поведение птиц зависит от погоды и сезона.',
  },
] as const

/** The meta description, also used as the JSON-LD event description. */
const walkDescription = (walk: { title: string; startsAt: Date }) =>
  buildEventDescription(walk.title, formatDayMonth(walk.startsAt), WALK_DESCRIPTION_TAIL)

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const walk = await prisma.walk.findFirst({
    where: { slug, status: EventStatus.ACTIVE },
    select: { title: true, startsAt: true, coverPhotoUrl: true, coverPhotoAlt: true },
  })
  if (!walk) return { title: buildPageTitle(WALK_FALLBACK_TITLE) }
  const title = buildPageTitle(walk.title)
  return buildPageMetadata({
    title,
    description: walkDescription(walk),
    path: ROUTES.walk(slug),
    image: walk.coverPhotoUrl ? { url: walk.coverPhotoUrl, alt: coverAlt(walk) } : undefined,
  })
}

export default async function WalkPage({ params }: Props) {
  const { slug } = await params

  const walk = await prisma.walk.findFirst({
    where: { slug, status: EventStatus.ACTIVE },
    select: {
      id: true,
      title: true,
      subtitle: true,
      description: true,
      startsAt: true,
      endsAt: true,
      priceKopecks: true,
      capacity: true,
      coverPhotoUrl: true,
      coverPhotoCredit: true,
      coverPhotoAlt: true,
      guide: {
        select: {
          name: true,
          photoUrl: true,
          education: true,
          achievements: true,
          profileLinks: true,
        },
      },
      ticketTypes: {
        select: { id: true, name: true, priceKopecks: true, capacity: true },
        orderBy: SORT_ASC,
      },
      _count: { select: { tickets: true } },
    },
  })

  if (!walk) {
    // A finished or cancelled walk's URL may still be linked or indexed: send it to the list
    if (await isFinishedWalk(slug)) permanentRedirect(ROUTES.walks)
    notFound()
  }

  const spotsLeft = walk.capacity - walk._count.tickets
  const isSoldOut = spotsLeft <= 0

  const resolvedTicketTypes = walk.ticketTypes.map((t) => ({
    id: t.id,
    name: t.name,
    priceKopecks: t.priceKopecks ?? walk.priceKopecks,
    soldOut: isSoldOut || t.capacity === 0,
  }))

  const jsonLd = buildWalkEventJsonLd({
    walk: { ...walk, spotsLeft },
    description: walkDescription(walk),
    url: absoluteUrl(env.APP_URL, ROUTES.walk(slug)),
    siteUrl: env.APP_URL,
  })

  return (
    <main className={`container ${styles.page}`}>
      <JsonLd data={jsonLd} />
      {isSoldOut && (
        <div className={styles.noticeBanner}>
          <NoticeBanner
            title="Билеты закончились"
            text="Все билеты распроданы на эту прогулку, выберете пожалуйста другую"
          />
        </div>
      )}

      <WalkHero
        title={walk.title}
        subtitle={walk.subtitle}
        startsAt={walk.startsAt}
        endsAt={walk.endsAt}
        spotsLeft={spotsLeft}
        coverPhotoUrl={walk.coverPhotoUrl}
        coverPhotoCredit={walk.coverPhotoCredit}
        coverPhotoAlt={walk.coverPhotoAlt}
        isSoldOut={isSoldOut}
      />

      <WalkAbout description={walk.description} guide={walk.guide} />

      <PrivateHighlights
        title="Важно знать"
        highlights={WALK_HIGHLIGHTS}
        more={{ label: 'Подробнее', href: ROUTES.faq }}
      />

      <section id="payment" className={styles.paymentSection}>
        <h2 className={`text-h1 ${styles.paymentTitle}`}>Оплата</h2>
        <WalkCheckoutForm
          walkId={walk.id}
          walkSlug={slug}
          walkTitle={walk.title}
          startsAt={walk.startsAt}
          endsAt={walk.endsAt}
          priceKopecks={walk.priceKopecks}
          ticketTypes={resolvedTicketTypes}
          isSoldOut={isSoldOut}
        />
      </section>

      <div className={styles.certificateBand}>
        <CertificateCTABand />
      </div>
    </main>
  )
}
