import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Hero } from '@/components/Hero/Hero'

vi.mock('next/image', () => ({
  getImageProps: ({ src, alt }: { src: string; alt: string }) => ({ props: { src, srcSet: src, alt } }),
}))

vi.mock('@/lib/footer-birds', () => ({
  getHeroBird: vi.fn(() => ({
    desktop: { src: '/hero-footer-birds/hero-robin.png', name: 'Robin' },
    mobile: { src: '/hero-footer-birds/mobile-kingfisher.png', name: 'Kingfisher' },
  })),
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
    expect(h1).toHaveTextContent('Помогаем природе через образование людей')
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

  it('serves the mobile bird as the fallback <img>', () => {
    const { container } = render(<Hero />)
    const img = container.querySelector('[data-testid="hero-media"] picture img')
    expect(img).toHaveAttribute('src', '/hero-footer-birds/mobile-kingfisher.png')
  })

  it('uses the desktop bird name as alt text', () => {
    render(<Hero />)
    expect(screen.getByAltText('Robin')).toBeInTheDocument()
  })

  it('renders no <img> when getHeroBird returns null', async () => {
    const { getHeroBird } = await import('@/lib/footer-birds')
    vi.mocked(getHeroBird).mockReturnValueOnce(null)
    const { container } = render(<Hero />)
    expect(container.querySelector('[data-testid="hero-media"] img')).toBeNull()
  })
})
