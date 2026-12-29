import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Footer } from '@/components/Footer'

vi.mock('next/image', () => ({
  default: ({ src, alt, width, height }: { src: string; alt: string; width?: number; height?: number }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} width={width} height={height} />
  ),
}))

vi.mock('@/lib/footer-birds', () => ({
  getPageBird: vi.fn(() => ({ src: '/hero-footer-birds/kingfisher.png', name: 'Kingfisher', width: 1800, height: 1440 })),
}))

describe('Footer — structure', () => {
  it('renders a <footer> element', () => {
    const { container } = render(<Footer />)
    expect(container.querySelector('footer')).toBeInTheDocument()
  })
})

describe('Footer — logo block', () => {
  it('renders the Logo', () => {
    render(<Footer />)
    expect(screen.getByRole('img', { name: 'Birdwatching Moscow' })).toBeInTheDocument()
  })

  it('renders the tagline', () => {
    render(<Footer />)
    expect(screen.getByText(/Знакомим людей с птицами/)).toBeInTheDocument()
  })
})

describe('Footer — bird photo', () => {
  it('shows the page bird from getPageBird — the same bird as the hero — on every screen size', () => {
    const { container } = render(<Footer />)
    expect(container.querySelector('footer picture')).toBeNull()
    expect(screen.getByAltText('Kingfisher')).toHaveAttribute('src', '/hero-footer-birds/kingfisher.png')
  })

  it('passes the file’s pixel size so the browser reserves the right space', () => {
    render(<Footer />)
    const img = screen.getByAltText('Kingfisher')
    expect(img).toHaveAttribute('width', '1800')
    expect(img).toHaveAttribute('height', '1440')
  })

  it('uses bird name from getPageBird as alt text', () => {
    render(<Footer />)
    expect(screen.getByAltText('Kingfisher')).toBeInTheDocument()
  })

  it('renders no bird image when getPageBird returns null', async () => {
    const { getPageBird } = await import('@/lib/footer-birds')
    vi.mocked(getPageBird).mockReturnValueOnce(null)
    const { container } = render(<Footer />)
    expect(container.querySelector('img')).toBeNull()
  })
})

describe('Footer — «события» column', () => {
  it('renders column label «СОБЫТИЯ»', () => {
    render(<Footer />)
    expect(screen.getByText('СОБЫТИЯ')).toBeInTheDocument()
  })

  it('renders link «Прогулки» → /walks', () => {
    render(<Footer />)
    const link = screen.getByRole('link', { name: 'Прогулки' })
    expect(link).toHaveAttribute('href', '/walks')
  })

  it('renders link «Экспедиции» → /expeditions', () => {
    render(<Footer />)
    const link = screen.getByRole('link', { name: 'Экспедиции' })
    expect(link).toHaveAttribute('href', '/expeditions')
  })

  it('renders link «Частные» → /private', () => {
    render(<Footer />)
    const link = screen.getByRole('link', { name: 'Частные' })
    expect(link).toHaveAttribute('href', '/private')
  })
})

describe('Footer — «прочее» column', () => {
  it('renders column label «ПРОЧЕЕ»', () => {
    render(<Footer />)
    expect(screen.getByText('ПРОЧЕЕ')).toBeInTheDocument()
  })

  it('renders link «О проекте» → /about', () => {
    render(<Footer />)
    const link = screen.getByRole('link', { name: 'О проекте' })
    expect(link).toHaveAttribute('href', '/about')
  })

  it('renders link «FAQ» → /faq', () => {
    render(<Footer />)
    const link = screen.getByRole('link', { name: 'FAQ' })
    expect(link).toHaveAttribute('href', '/faq')
  })

  it('renders link «Книга» → /book', () => {
    render(<Footer />)
    const link = screen.getByRole('link', { name: 'Книга' })
    expect(link).toHaveAttribute('href', '/book')
  })

  it('renders link «Сертификаты» → /certificates', () => {
    render(<Footer />)
    const link = screen.getByRole('link', { name: 'Сертификаты' })
    expect(link).toHaveAttribute('href', '/certificates')
  })

  it('renders link «BirdID» → /birdid', () => {
    render(<Footer />)
    const link = screen.getByRole('link', { name: 'BirdID' })
    expect(link).toHaveAttribute('href', '/birdid')
  })

  it('renders link «СМИ о нас» → /media', () => {
    render(<Footer />)
    const link = screen.getByRole('link', { name: 'СМИ о нас' })
    expect(link).toHaveAttribute('href', '/media')
  })

  it('renders link «Партнёры» → /partners', () => {
    render(<Footer />)
    const link = screen.getByRole('link', { name: 'Партнёры' })
    expect(link).toHaveAttribute('href', '/partners')
  })

  it('lists «СМИ о нас» and «Партнёры» last in «ПРОЧЕЕ», after «BirdID»', () => {
    render(<Footer />)
    const names = screen.getAllByRole('link').map((l) => l.textContent)
    const birdid = names.indexOf('BirdID')
    expect(names.slice(birdid, birdid + 3)).toEqual(['BirdID', 'СМИ о нас', 'Партнёры'])
  })
})

describe('Footer — «Контакты» column', () => {
  it('renders column label «КОНТАКТЫ»', () => {
    render(<Footer />)
    expect(screen.getByText('КОНТАКТЫ')).toBeInTheDocument()
  })

  it('renders email link with address as label', () => {
    render(<Footer />)
    const link = screen.getByRole('link', { name: 'birdwatching@mail.ru' })
    expect(link).toBeInTheDocument()
    expect(link).toHaveAttribute('href', 'mailto:birdwatching@mail.ru')
  })

  it('renders link «ВКонтакте»', () => {
    render(<Footer />)
    expect(screen.getByRole('link', { name: 'ВКонтакте' })).toBeInTheDocument()
  })

  it('renders link «Телеграм»', () => {
    render(<Footer />)
    expect(screen.getByRole('link', { name: 'Телеграм' })).toBeInTheDocument()
  })
})

describe('Footer — bottom bar', () => {
  it('shows the current year with copyright symbol', () => {
    render(<Footer />)
    const year = new Date().getFullYear()
    expect(screen.getByText(`© ${year}`)).toBeInTheDocument()
  })

  it('renders «Оферта» link → /oferta', () => {
    render(<Footer />)
    const link = screen.getByRole('link', { name: 'Оферта' })
    expect(link).toHaveAttribute('href', '/oferta')
  })
})
