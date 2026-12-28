import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { ComponentProps } from 'react'

// Admin create forms put the create button at the bottom, full width, after all fields —
// same as the expedition, team and FAQ forms.

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => ({ get: () => null }),
}))
vi.mock('@/app/admin/walks/_actions', () => ({ createWalkFull: vi.fn() }))

import { WalkNewForm } from '@/app/admin/walks/new/WalkNewForm'

const GUIDES = [{ id: 1, name: 'Алексей' }] as ComponentProps<typeof WalkNewForm>['guides']

const createButton = () => screen.getByRole('button', { name: 'Создать черновик' })
const isAfter = (a: Element, b: Element) =>
  (b.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0

describe('new walk form — «Создать черновик» position', () => {
  it('comes after every field on the «Описание прогулки» tab', () => {
    const { container } = render(<WalkNewForm guides={GUIDES} />)
    const fields = container.querySelectorAll('input, textarea, select')
    expect(fields.length).toBeGreaterThan(0)
    expect(isAfter(createButton(), fields[fields.length - 1])).toBe(true)
  })

  it('comes after every field on the «Информация в билете» tab', () => {
    const { container } = render(<WalkNewForm guides={GUIDES} />)
    fireEvent.click(screen.getByRole('button', { name: 'Информация в билете' }))
    const fields = container.querySelectorAll('input, textarea, select')
    expect(fields.length).toBeGreaterThan(0)
    expect(isAfter(createButton(), fields[fields.length - 1])).toBe(true)
  })
})
