import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { HomePartners } from '@/components/HomePartners/HomePartners'

vi.mock('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} />
  ),
}))

describe('HomePartners — structure', () => {
  it('renders a <section> with data-testid="home-partners"', () => {
    render(<HomePartners />)
    expect(screen.getByTestId('home-partners').tagName).toBe('SECTION')
  })

  it('renders the section heading', () => {
    render(<HomePartners />)
    expect(
      screen.getByRole('heading', { level: 2, name: 'Друзья и партнёры проекта' }),
    ).toBeInTheDocument()
  })
})

describe('HomePartners — logos', () => {
  it('renders the first 8 partner logos', () => {
    render(<HomePartners />)
    const imgs = screen.getAllByRole('img')
    expect(imgs).toHaveLength(8)
  })

  it('renders the first 8 logos, in order, with correct src and alt', () => {
    render(<HomePartners />)
    const logos = screen.getAllByRole('img').map((img) => [img.getAttribute('src'), img.getAttribute('alt')])
    expect(logos).toEqual([
      ['/images/partners/biofak.png',       'Биологический факультет МГУ'],
      ['/images/partners/leica.png',        'Leica'],
      ['/images/partners/pg.png',           'Парк Горького'],
      ['/images/partners/birdid.png',       'Bird ID'],
      ['/images/partners/macaulay.png',     'Macaulay Library'],
      ['/images/partners/elements.png',     'Элементы'],
      ['/images/partners/sopr.jpg',         'Союз охраны птиц России'],
      ['/images/partners/astrkhanskiy.jpg', 'Астраханский государственный заповедник'],
    ])
  })

  it('each logo links to a new tab', () => {
    render(<HomePartners />)
    const links = screen.getAllByRole('link').filter(
      (l) => l !== screen.queryByRole('link', { name: 'Посмотреть все' }),
    )
    expect(links).toHaveLength(8)
    links.forEach((link) => {
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    })
  })
})

describe('HomePartners — button', () => {
  it('renders "Посмотреть все" linking to /partners', () => {
    render(<HomePartners />)
    expect(screen.getByRole('link', { name: 'Посмотреть все' })).toHaveAttribute('href', '/partners')
  })
})
