import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ROUTES } from '@/utils/routes'

vi.mock('next/navigation', () => ({ usePathname: () => '/admin/walks' }))

import { AdminNav } from '@/components/admin/AdminNav'

const navLabels = () => screen.getAllByRole('link').map(a => a.textContent?.trim() ?? '')

describe('AdminNav — «Покупки» (SC-14)', () => {
  it('ROUTES.admin.orders is /admin/orders', () => {
    expect(ROUTES.admin.orders).toBe('/admin/orders')
  })

  it('links «Покупки» to /admin/orders, directly before «Пользователи»', () => {
    render(<AdminNav />)
    expect(screen.getByRole('link', { name: 'Покупки' })).toHaveAttribute('href', '/admin/orders')
    const labels = navLabels()
    expect(labels.indexOf('Покупки')).toBe(labels.indexOf('Пользователи') - 1)
  })
})
