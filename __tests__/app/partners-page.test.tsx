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

const logoSources = (root: HTMLElement) =>
  within(root).getAllByRole('img').map((img) => [img.getAttribute('src'), img.getAttribute('alt')])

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
  it('renders all 8 partner logos with src and alt', () => {
    render(<PartnersPage />)
    expect(screen.getAllByRole('img')).toHaveLength(8)
    expect(screen.getByAltText('Биологический факультет МГУ')).toHaveAttribute('src', '/images/partners/biofak.png')
    expect(screen.getByAltText('Leica')).toHaveAttribute('src', '/images/partners/leica.png')
    expect(screen.getByAltText('Парк Горького')).toHaveAttribute('src', '/images/partners/pg.png')
    expect(screen.getByAltText('Bird ID')).toHaveAttribute('src', '/images/partners/birdid.png')
    expect(screen.getByAltText('Macaulay Library')).toHaveAttribute('src', '/images/partners/macaulay.png')
    expect(screen.getByAltText('Monticola')).toHaveAttribute('src', '/images/partners/monticola.png')
    expect(screen.getByAltText('Элементы')).toHaveAttribute('src', '/images/partners/elements.png')
    expect(screen.getByAltText('Союз охраны птиц России')).toHaveAttribute('src', '/images/partners/sopr.png')
  })

  it('shows the same logos, in the same order, as the home page section', () => {
    const page = render(<PartnersPage />)
    const pageLogos = logoSources(page.container)
    page.unmount()

    const home = render(<HomePartners />)
    expect(pageLogos).toEqual(logoSources(home.container))
  })

  it('renders the logos as a list, one item per logo', () => {
    render(<PartnersPage />)
    const list = screen.getByRole('list', { name: 'Партнёры проекта' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(8)
  })

  it('each logo link opens in a new tab', () => {
    render(<PartnersPage />)
    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(8)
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
