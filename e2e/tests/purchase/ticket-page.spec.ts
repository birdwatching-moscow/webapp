import { test, expect } from '../../fixtures'
import { BUY_WALK, BUYER_ORDER, FOREIGN_ORDER, MISSING_ID } from '../../fixtures/seedData'
import { GUEST_STATE, USER2_STATE } from '../../support/authStates'

// SC7. The project's default storage state is E2E_USER.

test.describe('Ticket page as E2E_USER', () => {
  test('the owner sees the ticket', async ({ ticketPage }) => {
    const res = await ticketPage.goto(BUYER_ORDER.ticketId)

    expect(res?.status()).toBe(200)
    await expect(ticketPage.heading).toHaveText('Спасибо за покупку билета на прогулку!')
    await expect(ticketPage.walkLink).toHaveAttribute('href', `/walks/${BUY_WALK.slug}`)
  })

  test("someone else's ticket is 404", async ({ ticketPage }) => {
    const res = await ticketPage.goto(FOREIGN_ORDER.ticketId)
    expect(res?.status()).toBe(404)
  })

  test('a ticket that does not exist is 404', async ({ ticketPage }) => {
    const res = await ticketPage.goto(MISSING_ID)
    expect(res?.status()).toBe(404)
  })
})

test.describe('Ticket page as its owner E2E_USER2', () => {
  test.use({ storageState: USER2_STATE })

  // Positive control for the 404 above: the same ticket is fine for its owner
  test('sees the ticket', async ({ ticketPage }) => {
    const res = await ticketPage.goto(FOREIGN_ORDER.ticketId)

    expect(res?.status()).toBe(200)
    await expect(ticketPage.heading).toHaveText('Спасибо за покупку билета на прогулку!')
  })
})

test.describe('Ticket page as a guest', () => {
  test.use({ storageState: GUEST_STATE })

  test('redirects to login and back', async ({ page, ticketPage }) => {
    await ticketPage.goto(BUYER_ORDER.ticketId)

    const url = new URL(page.url())
    expect(url.pathname).toBe('/login')
    expect(url.searchParams.get('returnUrl')).toBe(`/tickets/${BUYER_ORDER.ticketId}`)
  })
})
