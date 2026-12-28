import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'

// seo-part-2: every indexed static page has exactly one h1, and it carries the page's search phrase.

const { getBirdIdPublic, faqFindMany } = vi.hoisted(() => ({
  getBirdIdPublic: vi.fn(),
  faqFindMany: vi.fn(),
}))

vi.mock('@/lib/walks', () => ({ getActiveWalks: vi.fn(() => Promise.resolve([])) }))
vi.mock('@/lib/expeditions', () => ({ getActiveExpeditions: vi.fn(() => Promise.resolve([])) }))
vi.mock('@/lib/team', () => ({
  getTeamMembers: vi.fn(() => Promise.resolve([])),
  getTeamMemberById: vi.fn(() => Promise.resolve(null)),
}))
vi.mock('@/lib/birdid', () => ({ getBirdIdPublic }))
vi.mock('@/lib/prisma', () => ({ prisma: { faq: { findMany: faqFindMany } } }))
vi.mock('@/lib/api/requests', () => ({ submitContactRequest: vi.fn() }))
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null, status: 'unauthenticated' }) }))
vi.mock('@/components/ContactModal/ContactModal', () => ({ ContactModal: () => null }))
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

import HomePage from '@/app/(site)/page'
import WalksPage from '@/app/(site)/walks/page'
import BirdIdPage from '@/app/(site)/birdid/page'
import FaqPage from '@/app/(site)/faq/page'
import PrivatePage from '@/app/(site)/private/page'
import ParksPage from '@/app/(site)/private-parks/page'
import ConsultationsPage from '@/app/(site)/private-consultations/page'
import LecturesPage from '@/app/(site)/private-lectures/page'
import CertificatesPage from '@/app/(site)/certificates/page'
import MediaPage from '@/app/(site)/media/page'
import PartnersPage from '@/app/(site)/partners/page'
import OfertaPage from '@/app/(site)/oferta/page'
import { BirdIdHeroInfo } from '@/components/birdid/BirdIdHeroInfo'
// These pages only wrap an async server component, which Testing Library cannot render: call it directly.
import { Expeditions } from '@/components/expeditions/Expeditions'
import { Team } from '@/components/team/Team'
import { BookPage } from '@/components/BookPage/BookPage'

type PageCase = [route: string, h1: string, renderPage: () => Promise<ReactElement> | ReactElement]

const PAGES: PageCase[] = [
  ['/', 'Бёрдвотчинг в Москве — помогаем природе через образование людей', () => HomePage()],
  ['/walks', 'Прогулки за птицами в Москве', () => WalksPage()],
  ['/expeditions', 'Экспедиции за птицами по России и миру', () => Expeditions()],
  ['/birdid', 'BirdID — курс по определению птиц', () => BirdIdPage()],
  ['/about', 'О проекте: бёрдвотчинг в Москве', () => Team()],
  ['/faq', 'Вопросы и ответы о бёрдвотчинге', () => FaqPage()],
  ['/private', 'Частные прогулки и лекции о птицах', () => <PrivatePage />],
  ['/private-parks', 'Прогулки с гидом в парках Москвы', () => <ParksPage />],
  ['/private-consultations', 'Консультации орнитологов', () => <ConsultationsPage />],
  ['/private-lectures', 'Лекции о птицах и бёрдвотчинге', () => <LecturesPage />],
  ['/certificates', 'Подарочный сертификат на бёрдвотчинг', () => <CertificatesPage />],
  ['/book', 'Книга «В том дереве слева»', () => BookPage()],
  ['/media', 'СМИ и материалы о бердвотчинге', () => <MediaPage />],
  ['/partners', 'Друзья и партнёры проекта', () => <PartnersPage />],
  ['/oferta', 'Публичная оферта', () => <OfertaPage />],
]

const expectSingleH1 = (text: string) => {
  const headings = screen.getAllByRole('heading', { level: 1 })
  expect(headings).toHaveLength(1)
  expect(headings[0]).toHaveTextContent(text, { normalizeWhitespace: true })
  expect(headings[0].textContent?.trim()).toBe(text)
}

beforeEach(() => {
  getBirdIdPublic.mockResolvedValue(null)
  faqFindMany.mockResolvedValue([])
})

describe('static pages: exactly one h1 with the search phrase', () => {
  it.each(PAGES)('%s → «%s»', async (_route, h1, renderPage) => {
    render(await renderPage())
    expectSingleH1(h1)
  })
})

describe('/birdid h1', () => {
  it('is rendered even when no course is in the database', async () => {
    getBirdIdPublic.mockResolvedValue(null)
    render(await BirdIdPage())
    expectSingleH1('BirdID — курс по определению птиц')
  })

  it('hero keeps the course title from the database, but not as the h1', () => {
    render(
      <BirdIdHeroInfo
        title="BirdID 2027"
        registrationOpen
        startsAt={null}
        endsAt={null}
        durationDays={null}
        durationHours={null}
        difficulty={null}
      />,
    )
    expectSingleH1('BirdID — курс по определению птиц')
    expect(screen.getByText('BirdID 2027')).toBeInTheDocument()
  })
})
