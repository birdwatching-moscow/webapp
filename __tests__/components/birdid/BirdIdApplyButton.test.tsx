import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'

// birdid-application-form SC8: «Заполнить форму» opens the on-site form, never an external link.

vi.mock('@/lib/api/requests', () => ({ submitContactRequest: vi.fn() }))
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null, status: 'unauthenticated' }) }))

import { BirdIdHeroInfo } from '@/components/birdid/BirdIdHeroInfo'
import { BirdIdInterested } from '@/components/birdid/BirdIdInterested'

const CTA = 'Заполнить форму'
// The modal is a lazy chunk; its first load under a busy full-suite run can pass the 1 s default.
const LAZY_LOAD_TIMEOUT_MS = 5000

const renderHero = (registrationOpen: boolean) =>
  render(
    <BirdIdHeroInfo
      title="BirdID 2027"
      registrationOpen={registrationOpen}
      startsAt={null}
      endsAt={null}
      durationDays={null}
      durationHours={null}
      difficulty={null}
    />,
  )

const renderInterested = (registrationOpen: boolean) =>
  render(<BirdIdInterested title="BirdID 2027" registrationOpen={registrationOpen} />)

describe.each([
  ['BirdIdHeroInfo', renderHero],
  ['BirdIdInterested', renderInterested],
])('%s — «Заполнить форму» (SC8)', (_name, renderBlock) => {
  it.each([true, false])('is a button, not a link, when registrationOpen = %s', (open) => {
    renderBlock(open)
    expect(screen.getByRole('button', { name: CTA })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: CTA })).toBeNull()
  })

  it('opens the dialog with «Запись на {title}» while registration is open', async () => {
    renderBlock(true)
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: CTA }))
    const dialog = await screen.findByRole('dialog', {}, { timeout: LAZY_LOAD_TIMEOUT_MS })
    expect(within(dialog).getByText('Запись на BirdID 2027')).toBeInTheDocument()
    expect(await within(dialog).findByLabelText('ФИО', {}, { timeout: LAZY_LOAD_TIMEOUT_MS })).toBeInTheDocument()
  })

  it('opens the dialog with the waitlist title while registration is closed', async () => {
    renderBlock(false)
    fireEvent.click(screen.getByRole('button', { name: CTA }))
    const dialog = await screen.findByRole('dialog', {}, { timeout: LAZY_LOAD_TIMEOUT_MS })
    expect(within(dialog).getByText('Запись в лист ожидания на следующий поток BirdID')).toBeInTheDocument()
  })
})
