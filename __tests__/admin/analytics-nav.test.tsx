import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ROUTES } from '@/utils/routes'

vi.mock('next/navigation', () => ({ usePathname: () => '/admin/walks' }))

import { AdminNav } from '@/components/admin/AdminNav'

const navLabels = () => screen.getAllByRole('link').map(a => a.textContent?.trim() ?? '')

describe('AdminNav — «Аналитика» (SC-17)', () => {
  it('ROUTES.admin.analytics is /admin/analytics', () => {
    expect(ROUTES.admin.analytics).toBe('/admin/analytics')
  })

  it('links «Аналитика» to /admin/analytics, between «FAQ» and «Покупки»', () => {
    render(<AdminNav />)
    expect(screen.getByRole('link', { name: 'Аналитика' })).toHaveAttribute('href', '/admin/analytics')
    const labels = navLabels()
    expect(labels.indexOf('Аналитика')).toBe(labels.indexOf('FAQ') + 1)
    expect(labels.indexOf('Покупки')).toBe(labels.indexOf('Аналитика') + 1)
  })
})
