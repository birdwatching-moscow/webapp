import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ROUTES, API_ROUTES } from '@/utils/routes'

// admin-faq SC34: «FAQ» tab in the admin nav, routes.

vi.mock('next/navigation', () => ({ usePathname: () => '/admin/faq' }))

import { AdminNav } from '@/components/admin/AdminNav'

describe('admin FAQ routes (SC34)', () => {
  it('page routes', () => {
    expect(ROUTES.admin.faq).toBe('/admin/faq')
    expect(ROUTES.admin.faqNew).toBe('/admin/faq/new')
  })

  it('API routes', () => {
    expect(API_ROUTES.admin.faq).toBe('/api/admin/faq')
    expect(API_ROUTES.admin.faqItem(5)).toBe('/api/admin/faq/5')
    expect(API_ROUTES.admin.faqReorder).toBe('/api/admin/faq/reorder')
  })
})

describe('AdminNav — «FAQ» (SC34)', () => {
  it('links «FAQ» to /admin/faq and marks it active on that page', () => {
    render(<AdminNav />)
    const link = screen.getByRole('link', { name: 'FAQ' })
    expect(link).toHaveAttribute('href', '/admin/faq')
    const active = screen.getAllByRole('link').filter(a => a.className.includes('active'))
    expect(active).toEqual([link])
  })
})
