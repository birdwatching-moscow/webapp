import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

// The real modal loads the payment widget; this stand-in exposes only what the form controls:
// whether the modal is open, and the order request it makes through onProceed.
vi.mock('@/components/purchase/CheckoutModal', () => ({
  CheckoutModal: ({ open, onProceed }: { open: boolean; onProceed: () => Promise<unknown> }) =>
    open ? (
      <div data-testid="checkout-modal">
        <button type="button" onClick={() => { void onProceed() }}>proceed</button>
      </div>
    ) : null,
}))

import { WalkCheckoutForm } from '@/app/(site)/walks/[slug]/WalkCheckoutForm'
import { HTTP_STATUS_CONFLICT, HTTP_STATUS_INTERNAL_SERVER_ERROR, HTTP_STATUS_NOT_FOUND } from '@/lib/constants'

const WALK_NOT_FOUND_MESSAGE = 'Эта прогулка недоступна для покупки.'
const WALK_UNAVAILABLE_MESSAGE = 'Продажа билетов на эту прогулку закрыта.'
const CAPACITY_EXCEEDED_MESSAGE = 'К сожалению, места закончились.'

const fetchMock = vi.fn()

const respondWith = (status: number, body: Record<string, unknown>) =>
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }))

const renderForm = () =>
  render(
    <WalkCheckoutForm
      walkId="00000000-0000-4000-8000-000000000000"
      walkSlug="walk"
      walkTitle="Лесная прогулка"
      startsAt={new Date('2027-01-10T07:00:00Z')}
      endsAt={null}
      priceKopecks={75000}
      ticketTypes={[]}
    />,
  )

const submitAndProceed = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Купить' }))
  fireEvent.click(await screen.findByRole('button', { name: 'proceed' }))
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', fetchMock)
})

describe('WalkCheckoutForm — checkout error codes', () => {
  it('closes the modal and explains when the walk is not found', async () => {
    respondWith(HTTP_STATUS_NOT_FOUND, { code: 'WALK_NOT_FOUND' })
    renderForm()
    await submitAndProceed()
    expect(await screen.findByRole('alert')).toHaveTextContent(WALK_NOT_FOUND_MESSAGE)
    expect(screen.queryByTestId('checkout-modal')).not.toBeInTheDocument()
  })

  it('closes the modal and explains when ticket sales for the walk are closed', async () => {
    respondWith(HTTP_STATUS_CONFLICT, { code: 'WALK_UNAVAILABLE' })
    renderForm()
    await submitAndProceed()
    expect(await screen.findByRole('alert')).toHaveTextContent(WALK_UNAVAILABLE_MESSAGE)
    expect(screen.queryByTestId('checkout-modal')).not.toBeInTheDocument()
  })

  it('still closes the modal and explains when seats ran out', async () => {
    respondWith(HTTP_STATUS_CONFLICT, { code: 'CAPACITY_EXCEEDED' })
    renderForm()
    await submitAndProceed()
    expect(await screen.findByRole('alert')).toHaveTextContent(CAPACITY_EXCEEDED_MESSAGE)
    expect(screen.queryByTestId('checkout-modal')).not.toBeInTheDocument()
  })

  it('leaves an unknown server error to the modal', async () => {
    respondWith(HTTP_STATUS_INTERNAL_SERVER_ERROR, {})
    renderForm()
    await submitAndProceed()
    expect(screen.getByTestId('checkout-modal')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
