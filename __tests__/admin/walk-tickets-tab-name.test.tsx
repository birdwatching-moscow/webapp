import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'

// walk-all-tickets SC10: the tab is «Билеты» (it lists every purchase, not only sold tickets).

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => ({ get: () => null }),
}))
vi.mock('@/app/admin/walks/_actions', () => ({
  updateWalkFull: vi.fn(),
  publishWalk: vi.fn(),
  cancelWalk: vi.fn(),
  deleteWalk: vi.fn(),
  reactivateWalk: vi.fn(),
  copyWalk: vi.fn(),
  getWalkPurchases: vi.fn().mockResolvedValue({ capacity: 10, rows: [] }),
  exportWalkParticipants: vi.fn(),
}))

import { WalkEditForm } from '@/app/admin/walks/[id]/WalkEditForm'
import { MANUAL_SECTIONS } from '@/lib/admin/manualContent'

type Props = ComponentProps<typeof WalkEditForm>

const walk = {
  id: 'walk-1', title: 'Утки', subtitle: null, description: '', startsAt: '', endsAt: '', location: '',
  coverPhotoUrl: '', coverPhotoCredit: null, guideId: 1, status: 'ACTIVE', reminderDaysBefore: null,
  ticketDateTime: null, meetingPoint: null, directions: null, accompaniment: null, importantInfo: null,
  ticketTypes: [{ name: 'Стандартный', priceKopecks: 50000, capacity: 10, description: null }],
} as unknown as Props['walk']

describe('walk form tab name', () => {
  it('reads «Билеты», not «Проданные билеты»', () => {
    render(<WalkEditForm walk={walk} guides={[{ id: 1, name: 'Алексей' }] as Props['guides']} />)
    expect(screen.getByRole('button', { name: 'Билеты' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Проданные билеты' })).toBeNull()
  })
})

describe('admin manual', () => {
  const text = JSON.stringify(MANUAL_SECTIONS)

  it('uses the new tab name everywhere', () => {
    expect(text).not.toContain('Проданные билеты')
    expect(text).toContain('«Билеты»')
  })

  it('explains that the tab shows paid, held and failed purchases', () => {
    expect(text).toContain(
      'На вкладке «Билеты» видны все покупки: оплаченные, места в брони (ещё не оплачены, держатся до указанного времени) и неудачные покупки. Фильтр сверху показывает только нужные.',
    )
  })
})
