import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ExpeditionBirds } from '@/components/expedition/ExpeditionBirds'

vi.mock('next/image', () => ({
  default: ({ src, alt, fill, priority: _priority, ...props }: { src: string; alt: string; fill?: boolean; priority?: boolean; [key: string]: unknown }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} data-fill={fill ? 'true' : undefined} {...props} />
  ),
}))

const KINGFISHER = { url: 'https://example.com/kingfisher.jpg', species: 'Зимородок', author: 'Иван Петров' }

describe('ExpeditionBirds — species and photographer', () => {
  it('uses the species as the alt text', () => {
    render(<ExpeditionBirds items={[KINGFISHER]} />)
    expect(screen.getByRole('img', { name: 'Зимородок' })).toHaveAttribute('src', KINGFISHER.url)
  })

  it('keeps the photographer out of the alt text', () => {
    render(<ExpeditionBirds items={[KINGFISHER]} />)
    expect(screen.getByRole('img').getAttribute('alt')).not.toContain('Иван Петров')
  })

  it('shows species and photographer in the ⓘ caption', () => {
    render(<ExpeditionBirds items={[KINGFISHER]} />)
    expect(screen.getByText('Зимородок · Фото: Иван Петров')).toBeInTheDocument()
    expect(screen.getByLabelText('Автор фото')).toBeInTheDocument()
  })

  it('renders a legacy entry (info only) exactly as before: info as alt and caption', () => {
    render(<ExpeditionBirds items={[{ url: '/old.jpg', species: 'Нерпа, фото Марии', author: '' }]} />)
    expect(screen.getByRole('img', { name: 'Нерпа, фото Марии' })).toBeInTheDocument()
    expect(screen.getByText('Нерпа, фото Марии', { selector: 'p' })).toBeInTheDocument()
  })
})
