import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AspectRatioImage } from '@/components/ui/aspect-ratio-image/AspectRatioImage'
import { IMAGE_SIZES } from '@/utils/imageSizes'
import { IMAGE_PLACEHOLDER } from '@/utils/placeholders'

vi.mock('next/image', () => ({
  default: ({ src, alt, fill, ...props }: { src: string; alt: string; fill?: boolean; [key: string]: unknown }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} data-fill={fill ? 'true' : undefined} {...props} />
  ),
}))

describe('AspectRatioImage — no src (placeholder mode)', () => {
  it('renders the placeholder image for the ratio when src is not provided', () => {
    const { container } = render(<AspectRatioImage ratio="4-3" alt="A bird" />)
    expect(container.querySelector('img')).toHaveAttribute('src', IMAGE_PLACEHOLDER['4-3'])
  })

  it('placeholder is decorative: empty alt, not the photo description', () => {
    const { container } = render(<AspectRatioImage ratio="16-9" alt="A bird" />)
    expect(container.querySelector('img')).toHaveAttribute('alt', '')
    expect(screen.queryByAltText('A bird')).not.toBeInTheDocument()
  })
})

describe('AspectRatioImage — with src (image mode)', () => {
  it('renders a next/image when src is provided', () => {
    render(<AspectRatioImage ratio="16-9" src="/bird.jpg" alt="A bird" />)
    expect(screen.getByRole('img')).toBeInTheDocument()
  })

  it('image has the correct alt text', () => {
    render(<AspectRatioImage ratio="16-9" src="/bird.jpg" alt="A bird" />)
    expect(screen.getByAltText('A bird')).toBeInTheDocument()
  })

  it('image is rendered with fill prop', () => {
    render(<AspectRatioImage ratio="16-9" src="/bird.jpg" alt="A bird" />)
    expect(screen.getByRole('img')).toHaveAttribute('data-fill', 'true')
  })
})

describe('AspectRatioImage — aspect ratios', () => {
  const cases: Array<[string, string]> = [
    ['16-9', '16 / 9'],
    ['4-3', '4 / 3'],
    ['1-1', '1 / 1'],
    ['9-16', '9 / 16'],
  ]

  it.each(cases)('ratio="%s" sets aspect-ratio CSS to "%s"', (ratio, expected) => {
    const { container } = render(
      <AspectRatioImage ratio={ratio as '16-9' | '4-3' | '1-1' | '9-16'} alt="test" />
    )
    const wrapper = container.firstChild as HTMLElement
    expect(wrapper.style.aspectRatio).toBe(expected)
  })
})

describe('AspectRatioImage — className', () => {
  it('className is forwarded to the wrapper', () => {
    const { container } = render(<AspectRatioImage ratio="1-1" alt="test" className="my-img" />)
    expect(container.firstChild).toHaveClass('my-img')
  })
})

describe('AspectRatioImage — responsive sizes (required with fill)', () => {
  it('defaults sizes to a card width, not 100vw', () => {
    render(<AspectRatioImage ratio="16-9" src="/a.jpg" alt="A bird" />)
    expect(screen.getByRole('img', { name: 'A bird' })).toHaveAttribute('sizes', IMAGE_SIZES.cardThird)
  })

  it('passes a custom sizes value through', () => {
    render(<AspectRatioImage ratio="1-1" src="/a.jpg" alt="A bird" sizes="80px" />)
    expect(screen.getByRole('img', { name: 'A bird' })).toHaveAttribute('sizes', '80px')
  })
})
