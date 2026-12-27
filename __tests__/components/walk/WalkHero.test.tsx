import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { WalkHero } from '@/components/walk/WalkHero'
import { IMAGE_PLACEHOLDER } from '@/utils/placeholders'

vi.mock('next/image', () => ({
  default: ({ src, alt, fill, priority: _priority, ...props }: { src: string; alt: string; fill?: boolean; priority?: boolean; [key: string]: unknown }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} data-fill={fill ? 'true' : undefined} {...props} />
  ),
}))

const base = {
  title: 'Утренняя прогулка в Коломенском',
  startsAt: new Date('2027-05-12T06:00:00Z'),
  endsAt: new Date('2027-05-12T08:00:00Z'),
  spotsLeft: 5,
  isSoldOut: false,
}

describe('WalkHero — cover photo alt', () => {
  it('uses the title as alt for a real cover photo', () => {
    render(<WalkHero {...base} coverPhotoUrl="https://storage.yandexcloud.net/b/walks/a.jpg" />)
    expect(screen.getByAltText(base.title)).toHaveAttribute('src', 'https://storage.yandexcloud.net/b/walks/a.jpg')
  })

  it('renders the placeholder with an empty alt when there is no cover photo', () => {
    const { container } = render(<WalkHero {...base} coverPhotoUrl={null} />)
    const img = container.querySelector('img')
    expect(img).toHaveAttribute('src', IMAGE_PLACEHOLDER['4-3'])
    expect(img).toHaveAttribute('alt', '')
    expect(screen.queryByAltText(base.title)).not.toBeInTheDocument()
  })
})
