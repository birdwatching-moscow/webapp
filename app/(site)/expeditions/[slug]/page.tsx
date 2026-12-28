import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import { cache } from 'react'
import { auth } from '@/lib/auth'
import { getExpeditionSeo, getExpeditionBySlug, isFinishedExpedition } from '@/lib/expeditions'
import { NoticeBanner } from '@/components/NoticeBanner/NoticeBanner'
import { ExpeditionContactForm } from '@/components/expedition/ExpeditionContactForm'
import { ExpeditionHero } from '@/components/expedition/ExpeditionHero'
import { ExpeditionBirds } from '@/components/expedition/ExpeditionBirds'
import { ExpeditionFaq } from '@/components/expedition/ExpeditionFaq'
import { ExpeditionGuides } from '@/components/expedition/ExpeditionGuides'
import { ExpeditionProgramme } from '@/components/expedition/ExpeditionProgramme'
import { ExpeditionPricing } from '@/components/expedition/ExpeditionPricing'
import { ExpeditionContactTrigger } from '@/components/expedition/ExpeditionContactTrigger'
import { ROUTES } from '@/utils/routes'
import { buildPageTitle } from '@/utils/buildPageTitle'
import { EXPEDITION_FALLBACK_TITLE } from '@/lib/seo/pageTitles'
import { EXPEDITION_DESCRIPTION_TAIL } from '@/lib/seo/pageDescriptions'
import { buildEventDescription } from '@/utils/buildEventDescription'
import { buildPageMetadata } from '@/utils/buildPageMetadata'
import { coverAlt } from '@/utils/coverAlt'
import { formatExpeditionDate } from '@/utils/formatExpeditionDate'
import { env } from '@/lib/env'
import { JsonLd } from '@/components/JsonLd/JsonLd'
import { absoluteUrl, buildExpeditionEventJsonLd } from '@/lib/seo/structuredData'
import styles from './expedition.module.css'

type Props = { params: Promise<{ slug: string }> }

const getSeo = cache(getExpeditionSeo)

/** The meta description, also used as the JSON-LD event description. */
const expeditionDescription = (expedition: { title: string; startsAt: Date; endsAt: Date | null }) =>
  buildEventDescription(
    expedition.title,
    formatExpeditionDate(expedition.startsAt, expedition.endsAt),
    EXPEDITION_DESCRIPTION_TAIL,
  )

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const expedition = await getSeo(slug)
  if (!expedition) return { title: buildPageTitle(EXPEDITION_FALLBACK_TITLE) }
  const title = buildPageTitle(expedition.title)
  return buildPageMetadata({
    title,
    description: expeditionDescription(expedition),
    path: ROUTES.expedition(slug),
    image: expedition.coverPhotoUrl ? { url: expedition.coverPhotoUrl, alt: coverAlt(expedition) } : undefined,
  })
}

export default async function ExpeditionPage({ params }: Props) {
  const { slug } = await params
  const [expedition, session] = await Promise.all([getExpeditionBySlug(slug), auth()])
  if (!expedition) {
    // A finished or cancelled expedition's URL may still be linked or indexed: send it to the list
    if (await isFinishedExpedition(slug)) permanentRedirect(ROUTES.expeditions)
    notFound()
  }

  const isSoldOut  = expedition.spotsLeft <= 0
  const hasTickets = expedition.ticketTypes.length > 0
  const useModal   = hasTickets && !isSoldOut

  const jsonLd = buildExpeditionEventJsonLd({
    expedition,
    description: expeditionDescription(expedition),
    url: absoluteUrl(env.APP_URL, ROUTES.expedition(slug)),
    siteUrl: env.APP_URL,
  })

  return (
    <main className={`container ${styles.page}`}>
      <JsonLd data={jsonLd} />
      {isSoldOut && (
        <div className={styles.noticeBanner}>
          <NoticeBanner
            title="Мест нет"
            text="Запишитесь в лист ожидания — форма для заявки ниже на странице"
          />
        </div>
      )}

      <ExpeditionHero
        title={expedition.title}
        description={expedition.description}
        startsAt={expedition.startsAt}
        endsAt={expedition.endsAt}
        durationDays={expedition.durationDays}
        totalSpots={expedition.totalSpots}
        spotsLeft={expedition.spotsLeft}
        difficulty={expedition.difficulty}
        coverPhotoUrl={expedition.coverPhotoUrl}
        coverPhotoCredit={expedition.coverPhotoCredit}
        coverPhotoAlt={expedition.coverPhotoAlt}
        isSoldOut={isSoldOut}
        signUpHref={useModal ? '#pricing' : '#contact'}
      />

      {expedition.aboutTitle && expedition.aboutText && (
        <div className={styles.about}>
          <h2 className={`text-h1 ${styles.aboutTitle}`}>{expedition.aboutTitle}</h2>
          <p className={`text-body-l ${styles.aboutDesc}`}>{expedition.aboutText}</p>
        </div>
      )}

      {expedition.galleryItems.length > 0 && (
        <ExpeditionBirds items={expedition.galleryItems} />
      )}

      {expedition.days.length > 0 && (
        <ExpeditionProgramme
          days={expedition.days}
          coverPhotoUrl={expedition.coverPhotoUrl}
          coverPhotoAlt={expedition.coverPhotoAlt}
          title={expedition.title}
          startsAt={expedition.startsAt}
        />
      )}

      {expedition.guides.length > 0 && (
        <ExpeditionGuides guides={expedition.guides} />
      )}

      {expedition.checklistItems.length > 0 && (
        <ExpeditionFaq items={expedition.checklistItems} />
      )}

      <ExpeditionPricing
        ticketTypes={expedition.ticketTypes}
        includedItems={expedition.includedItems}
        excludedItems={expedition.excludedItems}
        cta={useModal
          ? <ExpeditionContactTrigger expeditionId={expedition.id} />
          : null
        }
      />

      {!useModal && (
        <div id="contact">
          <ExpeditionContactForm
            expeditionId={expedition.id}
            initialName={session?.user?.name ?? ''}
            initialEmail={session?.user?.email ?? ''}
            waitingList={!hasTickets || isSoldOut}
          />
        </div>
      )}
    </main>
  )
}
