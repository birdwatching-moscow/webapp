import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { LocationCard } from '@/components/cards/LocationCard'
import { IMAGE_PLACEHOLDER } from '@/utils/placeholders'

vi.mock('next/image', () => ({
  default: ({ src, alt, fill, ...props }: { src: string; alt: string; fill?: boolean; [key: string]: unknown }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} data-fill={fill ? 'true' : undefined} {...props} />
  ),
}))

const base = {
  name: 'Измайловский парк',
  description: 'Старейший лесопарк Москвы с богатой орнитофауной.',
  species: 'кряква, зяблик, большая синица',
  imageAlt: 'Фото локации',
}

const credit = {
  author: 'Ivtorov',
  sourceUrl: 'https://commons.wikimedia.org/wiki/File:2016-MSU.jpg',
  license: 'CC BY-SA 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
}

describe('LocationCard — content', () => {
  it('renders name', () => {
    render(<LocationCard {...base} />)
    expect(screen.getByText(base.name)).toBeInTheDocument()
  })

  it('name has text-h2 class', () => {
    render(<LocationCard {...base} />)
    expect(screen.getByText(base.name).className).toMatch(/text-h2/)
  })

  it('renders description', () => {
    render(<LocationCard {...base} />)
    expect(screen.getByText(base.description)).toBeInTheDocument()
  })

  it('renders "Птицы: " prefix followed by species value', () => {
    render(<LocationCard {...base} />)
    const el = screen.getByText(/Птицы:/)
    expect(el.textContent).toContain('Птицы:')
    expect(el.textContent).toContain(base.species)
  })
})

describe('LocationCard — image', () => {
  it('renders the 16:9 placeholder image when imageUrl is not provided', () => {
    const { container } = render(<LocationCard {...base} />)
    const img = container.querySelector('img')
    expect(img).toHaveAttribute('src', IMAGE_PLACEHOLDER['16-9'])
    expect(img).toHaveAttribute('alt', '')
  })

  it('renders img element when imageUrl is provided', () => {
    render(<LocationCard {...base} imageUrl="/location.jpg" />)
    expect(screen.getByAltText(base.imageAlt)).toBeInTheDocument()
  })

  it('photo with a credit has an info icon revealing the author and license links', () => {
    render(<LocationCard {...base} imageUrl="/location.jpg" photoCredit={credit} />)
    expect(screen.getByTestId('photo-info-icon')).toBeInTheDocument()
    expect(screen.getByTestId('photo-caption')).toHaveTextContent('Ivtorov, CC BY-SA 4.0')
    expect(screen.getByRole('link', { name: 'Ivtorov' })).toHaveAttribute('href', credit.sourceUrl)
  })

  it('photo without a credit shows the image but no info icon', () => {
    render(<LocationCard {...base} imageUrl="/location.jpg" />)
    expect(screen.getByAltText(base.imageAlt)).toHaveAttribute('src', '/location.jpg')
    expect(screen.queryByTestId('photo-info-icon')).toBeNull()
    expect(screen.queryByText(/lorem ipsum/i)).toBeNull()
  })

  it('placeholder (no photo) has no info icon', () => {
    render(<LocationCard {...base} />)
    expect(screen.queryByTestId('photo-info-icon')).toBeNull()
  })
})

describe('LocationCard — structure', () => {
  it('root element is <article>', () => {
    const { container } = render(<LocationCard {...base} />)
    expect(container.firstChild?.nodeName).toBe('ARTICLE')
  })

  it('className prop is forwarded to the root element', () => {
    const { container } = render(<LocationCard {...base} className="extra" />)
    expect(container.firstChild).toHaveClass('extra')
  })

  it('renders no interactive elements', () => {
    const { container } = render(<LocationCard {...base} />)
    expect(container.querySelector('button')).toBeNull()
    expect(container.querySelector('a')).toBeNull()
  })
})
