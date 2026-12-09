import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ROUTES } from '@/utils/routes'
import { MANUAL_SECTIONS } from '@/lib/admin/manualContent'

vi.mock('next/navigation', () => ({ usePathname: () => '/admin/walks' }))

import { AdminNav } from '@/components/admin/AdminNav'

const MANUAL_LABEL = 'Инструкция'

const navLabels = () => screen.getAllByRole('link').map(a => a.textContent?.trim() ?? '')

describe('AdminNav — «Инструкция» link', () => {
  it('ROUTES.admin.help is /admin/help', () => {
    expect(ROUTES.admin.help).toBe('/admin/help')
  })

  it('links «Инструкция» to /admin/help', () => {
    render(<AdminNav />)
    expect(screen.getByRole('link', { name: MANUAL_LABEL })).toHaveAttribute('href', '/admin/help')
  })

  it('places «Инструкция» right after «Пользователи»', () => {
    render(<AdminNav />)
    const labels = navLabels()
    expect(labels.indexOf(MANUAL_LABEL)).toBe(labels.indexOf('Пользователи') + 1)
  })
})

describe('Manual covers every admin area', () => {
  it('has a section titled after every sidebar item', () => {
    render(<AdminNav />)
    const titles = MANUAL_SECTIONS.map(s => s.title)
    for (const label of navLabels().filter(l => l !== MANUAL_LABEL)) {
      expect(titles, label).toContain(label)
    }
  })
})
