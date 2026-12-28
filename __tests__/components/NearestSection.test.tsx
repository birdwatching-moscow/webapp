import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { NearestSection } from '@/components/NearestSection/NearestSection'

describe('NearestSection — heading', () => {
  it('uses the shared section heading style (text-h1), like «Отзывы участников»', () => {
    render(<NearestSection><p>content</p></NearestSection>)
    expect(screen.getByRole('heading', { level: 2, name: 'Ближайшие' })).toHaveClass('text-h1')
  })

  it('applies text-h1 to a custom heading too', () => {
    render(<NearestSection heading="Скоро"><p>content</p></NearestSection>)
    expect(screen.getByRole('heading', { level: 2, name: 'Скоро' })).toHaveClass('text-h1')
  })

  it('renders no heading when isEmpty', () => {
    render(<NearestSection isEmpty moreHref="/walks"><p>content</p></NearestSection>)
    expect(screen.queryByRole('heading')).toBeNull()
  })
})
