import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { WalkHero } from '@/components/walk/WalkHero'
import { ExpeditionHero } from '@/components/expedition/ExpeditionHero'
import { ExpeditionProgramme } from '@/components/expedition/ExpeditionProgramme'
import { ExpeditionCard } from '@/components/ExpeditionCard/ExpeditionCard'
import { FutureWalkCard } from '@/components/profile/FutureWalkCard'
import type { ExpeditionCardRow } from '@/lib/expeditions'
import type { FutureWalkRow } from '@/lib/walks'

// Every public cover uses «Что на фото» as its alt, and the event title when it is empty.

vi.mock('next/image', () => ({
  default: ({ src, alt, fill: _fill, priority: _priority, ...props }: { src: string; alt: string; fill?: boolean; priority?: boolean; [key: string]: unknown }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} {...props} />
  ),
}))

const TITLE = 'Утки на прудах Царицына'
const ALT = 'Кряква плывёт по пруду'
const COVER = 'https://storage.yandexcloud.net/b/walks/duck.jpg'
const STARTS = new Date('2099-05-12T06:00:00Z')
const ENDS = new Date('2099-05-14T08:00:00Z')

const CASES: Array<[string, string | null, string]> = [
  ['with «Что на фото»', ALT, ALT],
  ['without «Что на фото»', null, TITLE],
]

const coverImg = () => {
  const img = screen.getAllByRole('img').find(el => el.getAttribute('src') === COVER)
  if (!img) throw new Error('cover image not rendered')
  return img
}

describe.each(CASES)('cover alt %s', (_label, coverPhotoAlt, expected) => {
  it('WalkHero with a photo credit', () => {
    render(
      <WalkHero
        title={TITLE} startsAt={STARTS} endsAt={ENDS} spotsLeft={5} isSoldOut={false}
        coverPhotoUrl={COVER} coverPhotoCredit="Фото: Мария" coverPhotoAlt={coverPhotoAlt}
      />,
    )
    expect(coverImg()).toHaveAttribute('alt', expected)
  })

  it('WalkHero without a photo credit', () => {
    render(
      <WalkHero
        title={TITLE} startsAt={STARTS} endsAt={ENDS} spotsLeft={5} isSoldOut={false}
        coverPhotoUrl={COVER} coverPhotoAlt={coverPhotoAlt}
      />,
    )
    expect(coverImg()).toHaveAttribute('alt', expected)
  })

  it('ExpeditionHero', () => {
    render(
      <ExpeditionHero
        title={TITLE} description="Неделя на Байкале" startsAt={STARTS} endsAt={ENDS}
        durationDays={3} totalSpots={10} spotsLeft={5} difficulty={2}
        coverPhotoUrl={COVER} coverPhotoCredit="Фото: Мария" coverPhotoAlt={coverPhotoAlt}
        isSoldOut={false} signUpHref="#signup"
      />,
    )
    expect(coverImg()).toHaveAttribute('alt', expected)
  })

  it('ExpeditionProgramme', () => {
    render(
      <ExpeditionProgramme
        days={[{ dayNumber: 1, title: 'День 1', description: 'Едем', photoUrl: null, photoCredit: null }] as never}
        coverPhotoUrl={COVER} coverPhotoAlt={coverPhotoAlt} title={TITLE} startsAt={STARTS}
      />,
    )
    expect(coverImg()).toHaveAttribute('alt', expected)
  })

  it('ExpeditionCard', () => {
    const expedition = {
      id: 'exp-1', slug: 'baikal', title: TITLE, description: 'Неделя на Байкале',
      startsAt: STARTS, endsAt: ENDS, coverPhotoUrl: COVER, coverPhotoAlt,
    } as unknown as ExpeditionCardRow
    render(<ExpeditionCard expedition={expedition} />)
    expect(coverImg()).toHaveAttribute('alt', expected)
  })

  it('FutureWalkCard', () => {
    const walk = {
      ticketId: 't-1', title: TITLE, subtitle: null, startsAt: STARTS, endsAt: ENDS,
      coverPhotoUrl: COVER, coverPhotoAlt,
    } as unknown as FutureWalkRow
    render(<FutureWalkCard walk={walk} />)
    expect(coverImg()).toHaveAttribute('alt', expected)
  })
})
