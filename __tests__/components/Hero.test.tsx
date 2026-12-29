import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Hero } from '@/components/Hero/Hero'

vi.mock('next/image', () => ({
  default: ({ src, alt, width, height, priority }: { src: string; alt: string; width: number; height: number; priority?: boolean }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} width={width} height={height} data-priority={priority ? 'true' : undefined} />
  ),
}))

vi.mock('@/lib/footer-birds', () => ({
  getPageBird: vi.fn(() => ({ id: 'robin', src: '/hero-footer-birds/robin.png', name: 'Robin', width: 1800, height: 1440 })),
}))

describe('Hero — structure', () => {
  it('renders a <section> element', () => {
    const { container } = render(<Hero />)
    expect(container.querySelector('section')).toBeInTheDocument()
  })
})

describe('Hero — heading', () => {
  it('renders an <h1> with the heading text', () => {
    render(<Hero />)
    const h1 = screen.getByRole('heading', { level: 1 })
    expect(h1).toBeInTheDocument()
    expect(h1).toHaveTextContent('Бёрдвотчинг в Москве — помогаем природе через образование людей')
  })

  it('h1 has text-display class', () => {
    render(<Hero />)
    const h1 = screen.getByRole('heading', { level: 1 })
    expect(h1).toHaveClass('text-display')
  })
})

describe('Hero — subheading', () => {
  it('renders the subheading paragraph', () => {
    render(<Hero />)
    expect(
      screen.getByText(/Знакомим людей с птицами/)
    ).toBeInTheDocument()
  })

  it('subheading has text-body-l class', () => {
    render(<Hero />)
    const sub = screen.getByText(/Знакомим людей с птицами/)
    expect(sub).toHaveClass('text-body-l')
  })
})

describe('Hero — CTA button', () => {
  it('renders «Выбрать прогулку» link', () => {
    render(<Hero />)
    expect(screen.getByRole('link', { name: 'Выбрать прогулку' })).toBeInTheDocument()
  })

  it('CTA link points to /walks', () => {
    render(<Hero />)
    const link = screen.getByRole('link', { name: 'Выбрать прогулку' })
    expect(link).toHaveAttribute('href', '/walks')
  })
})

describe('Hero — media', () => {
  it('renders the hero-media container', () => {
    const { container } = render(<Hero />)
    expect(container.querySelector('[data-testid="hero-media"]')).toBeInTheDocument()
  })

  it('shows the page bird from getPageBird — the same file on every screen size', () => {
    const { container } = render(<Hero />)
    expect(container.querySelector('[data-testid="hero-media"] picture')).toBeNull()
    const imgs = container.querySelectorAll('[data-testid="hero-media"] img')
    expect(imgs).toHaveLength(1)
    expect(imgs[0]).toHaveAttribute('src', '/hero-footer-birds/robin.png')
  })

  it('passes the file’s pixel size so the browser reserves the right space', () => {
    render(<Hero />)
    const img = screen.getByAltText('Robin')
    expect(img).toHaveAttribute('width', '1800')
    expect(img).toHaveAttribute('height', '1440')
  })

  it('loads the bird with priority (above the fold)', () => {
    render(<Hero />)
    expect(screen.getByAltText('Robin')).toHaveAttribute('data-priority', 'true')
  })

  it('tags the hero media with the bird id so CSS can size each bird', () => {
    const { container } = render(<Hero />)
    expect(container.querySelector('[data-testid="hero-media"]')).toHaveAttribute('data-bird', 'robin')
  })

  it('has no bird id when there is no bird', async () => {
    const { getPageBird } = await import('@/lib/footer-birds')
    vi.mocked(getPageBird).mockReturnValueOnce(null)
    const { container } = render(<Hero />)
    expect(container.querySelector('[data-testid="hero-media"]')).not.toHaveAttribute('data-bird')
  })

  it('uses the bird name as alt text', () => {
    render(<Hero />)
    expect(screen.getByAltText('Robin')).toBeInTheDocument()
  })

  it('renders no <img> when getPageBird returns null', async () => {
    const { getPageBird } = await import('@/lib/footer-birds')
    vi.mocked(getPageBird).mockReturnValueOnce(null)
    const { container } = render(<Hero />)
    expect(container.querySelector('[data-testid="hero-media"] img')).toBeNull()
  })
})
