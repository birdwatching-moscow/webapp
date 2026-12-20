import { readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import PartnersPage, { metadata } from '@/app/(site)/partners/page'
import { HomePartners } from '@/components/HomePartners/HomePartners'

vi.mock('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} />
  ),
}))

const PARTNERS_DIR = path.join(process.cwd(), 'public', 'images', 'partners')
const IMAGE_FILE = /\.(png|jpe?g|webp|svg)$/i

const logoSources = (root: HTMLElement) =>
  within(root).getAllByRole('img').map((img) => [img.getAttribute('src'), img.getAttribute('alt')])

const ALL_LOGOS = [
  ['/images/partners/biofak.png',        'Биологический факультет МГУ'],
  ['/images/partners/leica.png',         'Leica'],
  ['/images/partners/pg.png',            'Парк Горького'],
  ['/images/partners/birdid.png',        'Bird ID'],
  ['/images/partners/macaulay.png',      'Macaulay Library'],
  ['/images/partners/elements.png',      'Элементы'],
  ['/images/partners/sopr.jpg',          'Союз охраны птиц России'],
  ['/images/partners/astrkhanskiy.jpg',  'Астраханский государственный заповедник'],
  ['/images/partners/inaturalist.png',   'iNaturalist'],
  ['/images/partners/pechora.png',       'Печоро-Илычский заповедник'],
  ['/images/partners/polistovskiy.jpg',  'Полистовский заповедник'],
  ['/images/partners/stopokno.png',      'Целая птица.рф'],
  ['/images/partners/tamron.png',        'Tamron'],
  ['/images/partners/pervozdannaya.png', 'Первозданная Россия'],
]

describe('Partners page', () => {
  it('renders the «Друзья и партнёры проекта» heading', () => {
    render(<PartnersPage />)
    expect(
      screen.getByRole('heading', { level: 1, name: 'Друзья и партнёры проекта' }),
    ).toBeInTheDocument()
  })

  it('sets the page title', () => {
    expect(metadata.title).toBe('Друзья и партнёры проекта | Birdwatching Moscow')
  })

  it('renders the subtitle «Проекты с которыми мы»', () => {
    render(<PartnersPage />)
    expect(screen.getByText('Проекты с которыми мы')).toBeInTheDocument()
  })
})

describe('Partners page — logos', () => {
  it('renders every partner logo, in order, with src and alt', () => {
    render(<PartnersPage />)
    expect(logoSources(document.body)).toEqual(ALL_LOGOS)
  })

  it('shows every image file in public/images/partners, and nothing else', () => {
    const files = readdirSync(PARTNERS_DIR).filter((f) => IMAGE_FILE.test(f)).map((f) => `/images/partners/${f}`)
    render(<PartnersPage />)
    const shown = logoSources(document.body).map(([src]) => src)
    expect([...shown].sort()).toEqual([...files].sort())
  })

  it('starts with the same 8 logos the home page section shows', () => {
    const page = render(<PartnersPage />)
    const pageLogos = logoSources(page.container)
    page.unmount()

    const home = render(<HomePartners />)
    expect(pageLogos.slice(0, 8)).toEqual(logoSources(home.container))
  })

  it('renders the logos as a list, one item per logo', () => {
    render(<PartnersPage />)
    const list = screen.getByRole('list', { name: 'Партнёры проекта' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(ALL_LOGOS.length)
  })

  it('each logo link opens in a new tab', () => {
    render(<PartnersPage />)
    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(ALL_LOGOS.length)
    links.forEach((link) => {
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    })
  })

  it('has no «Посмотреть все» button (that is only on the home page)', () => {
    render(<PartnersPage />)
    expect(screen.queryByRole('link', { name: 'Посмотреть все' })).toBeNull()
  })
})
