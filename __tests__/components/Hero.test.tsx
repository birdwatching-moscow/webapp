import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Hero } from '@/components/Hero/Hero'

vi.mock('next/image', () => ({
  getImageProps: ({ src, alt, width, height }: { src: string; alt: string; width: number; height: number }) =>
    ({ props: { src, srcSet: src, alt, width, height } }),
}))

const HERO_BIRD = {
  desktop: { src: '/hero-footer-birds/hero-robin.png', name: 'Robin', width: 1466, height: 818 },
  mobile:  { src: '/hero-footer-birds/mobile-hero-robin.png', name: 'Robin', width: 984, height: 549 },
  insetRight: false,
}

vi.mock('@/lib/footer-birds', () => ({
  getHeroBird: vi.fn(() => HERO_BIRD),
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

  it('serves the desktop bird from a (min-width: 1248px) <source>', () => {
    const { container } = render(<Hero />)
    const source = container.querySelector('[data-testid="hero-media"] picture source')
    expect(source).toHaveAttribute('media', '(min-width: 1248px)')
    expect(source).toHaveAttribute('srcset', '/hero-footer-birds/hero-robin.png')
  })

  it('shows the desktop bird at half its pixel size (files are exported at 2×)', () => {
    const { container } = render(<Hero />)
    const source = container.querySelector('[data-testid="hero-media"] picture source')
    expect(source).toHaveAttribute('width', '733')
    expect(source).toHaveAttribute('height', '409')
  })

  it('serves the mobile bird as the fallback <img> with its own proportions', () => {
    const { container } = render(<Hero />)
    const img = container.querySelector('[data-testid="hero-media"] picture img')
    expect(img).toHaveAttribute('src', '/hero-footer-birds/mobile-hero-robin.png')
    expect(img).toHaveAttribute('width', '984')
    expect(img).toHaveAttribute('height', '549')
  })

  it('uses the bird name as alt text', () => {
    render(<Hero />)
    expect(screen.getByAltText('Robin')).toBeInTheDocument()
  })

  it('is flush with the right edge by default', () => {
    const { container } = render(<Hero />)
    expect(container.querySelector('[data-testid="hero-media"]')).not.toHaveAttribute('data-inset', 'right')
  })

  it('insets the bird from the right edge when getHeroBird asks for it', async () => {
    const { getHeroBird } = await import('@/lib/footer-birds')
    vi.mocked(getHeroBird).mockReturnValueOnce({ ...HERO_BIRD, insetRight: true })
    const { container } = render(<Hero />)
    expect(container.querySelector('[data-testid="hero-media"]')).toHaveAttribute('data-inset', 'right')
  })

  it('renders no <img> when getHeroBird returns null', async () => {
    const { getHeroBird } = await import('@/lib/footer-birds')
    vi.mocked(getHeroBird).mockReturnValueOnce(null)
    const { container } = render(<Hero />)
    expect(container.querySelector('[data-testid="hero-media"] img')).toBeNull()
  })
})
