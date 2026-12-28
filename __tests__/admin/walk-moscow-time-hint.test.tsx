import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { WalkSectionDateTime } from '@/app/admin/walks/_sections/WalkSectionDateTime'

// Walk start/end are entered in Moscow time: a hint under the fields says so, and the inputs
// are described by it for screen readers. Expedition dates have no time, so no hint there.

const HINT = 'Время указывается по Москве'

const renderSection = (dateOnly = false) => render(
  <WalkSectionDateTime startsAt="" endsAt="" onStartsAt={vi.fn()} onEndsAt={vi.fn()} dateOnly={dateOnly} />,
)

describe('walk date/time — Moscow time hint', () => {
  it('shows the hint for date+time fields', () => {
    renderSection()
    expect(screen.getByText(HINT)).toBeInTheDocument()
  })

  it('start and end inputs are described by the hint', () => {
    renderSection()
    expect(screen.getByLabelText('Начало')).toHaveAccessibleDescription(HINT)
    expect(screen.getByLabelText('Окончание')).toHaveAccessibleDescription(HINT)
  })

  it('no hint for date-only fields (expeditions)', () => {
    renderSection(true)
    expect(screen.queryByText(HINT)).toBeNull()
  })
})
