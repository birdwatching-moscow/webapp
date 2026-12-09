import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('@/lib/walks', () => ({ getActiveWalks: vi.fn(() => Promise.resolve([])) }))
vi.mock('@/lib/expeditions', () => ({ getActiveExpeditions: vi.fn(() => Promise.resolve([])) }))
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

import Home from '@/app/(site)/page'

describe('Home page', () => {
  it('renders without errors', async () => {
    render(await Home())
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
  })

  it('renders the media section', async () => {
    render(await Home())
    expect(screen.getByTestId('home-media')).toBeInTheDocument()
  })

  it('does not render Админка link', async () => {
    const { container } = render(await Home())
    expect(container.querySelector('a[href="/admin/walks"]')).toBeNull()
  })
})
