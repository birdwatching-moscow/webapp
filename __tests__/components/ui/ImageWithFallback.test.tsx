import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ImageWithFallback } from '@/components/ui/image-with-fallback/ImageWithFallback'

vi.mock('next/image', () => ({
  default: ({ src, alt, fill, ...props }: { src: string; alt: string; fill?: boolean; [key: string]: unknown }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} data-fill={fill ? 'true' : undefined} {...props} />
  ),
}))

const FALLBACK = '/placeholders/fallback.png'

describe('ImageWithFallback — alt text', () => {
  it('keeps the alt text while the real photo is shown', () => {
    render(<ImageWithFallback src="/photo.jpg" fallbackSrc={FALLBACK} alt="Зимородок" fill />)
    expect(screen.getByAltText('Зимородок')).toHaveAttribute('src', '/photo.jpg')
  })

  it('switches to the fallback with an empty alt when the photo fails to load', () => {
    const { container } = render(
      <ImageWithFallback src="/broken.jpg" fallbackSrc={FALLBACK} alt="Зимородок" fill />,
    )
    fireEvent.error(screen.getByAltText('Зимородок'))

    const img = container.querySelector('img')
    expect(img).toHaveAttribute('src', FALLBACK)
    expect(img).toHaveAttribute('alt', '')
    expect(screen.queryByAltText('Зимородок')).not.toBeInTheDocument()
  })

  it('still calls a passed onError handler', () => {
    const onError = vi.fn()
    render(<ImageWithFallback src="/broken.jpg" fallbackSrc={FALLBACK} alt="Зимородок" fill onError={onError} />)
    fireEvent.error(screen.getByAltText('Зимородок'))
    expect(onError).toHaveBeenCalledTimes(1)
  })
})
