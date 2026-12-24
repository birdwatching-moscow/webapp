import { describe, it, expect } from 'vitest'
import {
  TICKET_ZERO_ERROR,
  TICKET_ZERO_PRICE_ERROR,
  TICKET_ZERO_CAPACITY_PUBLISH_ERROR,
  ticketRowZeroError,
  ticketFieldIsZero,
  ticketTypesZeroPriceError,
  ticketTypesZeroCapacityError,
} from '@/lib/admin/ticketValues'

// Walks and expeditions: a ticket type's price and quantity, when entered, must be greater than 0.

const row = (priceRub: string, capacity: string) => ({ priceRub, capacity })

describe('ticketFieldIsZero (form input value)', () => {
  it.each(['0', '00', '-1', '0.0'])('«%s» counts as zero', (v) => {
    expect(ticketFieldIsZero(v)).toBe(true)
  })

  it.each(['', '1', '1500', '0.5'])('«%s» is fine', (v) => {
    expect(ticketFieldIsZero(v)).toBe(false)
  })
})

describe('ticketRowZeroError (form)', () => {
  it('a price of 0 is an error', () => {
    expect(ticketRowZeroError([row('0', '10')])).toBe(TICKET_ZERO_ERROR)
  })

  it('a quantity of 0 is an error', () => {
    expect(ticketRowZeroError([row('1500', '0')])).toBe(TICKET_ZERO_ERROR)
  })

  it('one bad row among good ones is an error', () => {
    expect(ticketRowZeroError([row('1500', '10'), row('500', '0')])).toBe(TICKET_ZERO_ERROR)
  })

  it('empty values are not an error (a draft may leave them blank)', () => {
    expect(ticketRowZeroError([row('', '')])).toBeNull()
  })

  it('positive values are fine', () => {
    expect(ticketRowZeroError([row('1500', '10'), row('1', '1')])).toBeNull()
  })

  it('the message says both must be greater than 0', () => {
    expect(TICKET_ZERO_ERROR).toBe('Цена и количество билета должны быть больше 0')
  })
})

describe('ticketTypesZeroPriceError (server, on save)', () => {
  it('a price of 0 kopecks is refused', () => {
    expect(ticketTypesZeroPriceError([{ priceKopecks: 0 }])).toBe(TICKET_ZERO_PRICE_ERROR)
  })

  it('a negative price is refused', () => {
    expect(ticketTypesZeroPriceError([{ priceKopecks: -100 }])).toBe(TICKET_ZERO_PRICE_ERROR)
  })

  it('no price (null) is allowed for drafts', () => {
    expect(ticketTypesZeroPriceError([{ priceKopecks: null }])).toBeNull()
  })

  it('a positive price is fine', () => {
    expect(ticketTypesZeroPriceError([{ priceKopecks: 150_000 }])).toBeNull()
  })

  it('the message', () => {
    expect(TICKET_ZERO_PRICE_ERROR).toBe('Цена билета должна быть больше 0')
  })
})

describe('ticketTypesZeroCapacityError (server, on publish)', () => {
  it('a ticket type with 0 seats blocks publishing', () => {
    expect(ticketTypesZeroCapacityError([{ capacity: 10 }, { capacity: 0 }])).toBe(TICKET_ZERO_CAPACITY_PUBLISH_ERROR)
  })

  it('all positive is fine', () => {
    expect(ticketTypesZeroCapacityError([{ capacity: 10 }, { capacity: 1 }])).toBeNull()
  })

  it('the message', () => {
    expect(TICKET_ZERO_CAPACITY_PUBLISH_ERROR).toBe('Нельзя опубликовать: количество билетов каждого типа должно быть больше 0')
  })
})

describe('capacityFormValue (stored seats → form value)', () => {
  // Drafts store an empty «Количество» as 0: reopened, it must show empty, not a 0 that blocks saving.
  it('0 seats shows as an empty field', async () => {
    const { capacityFormValue } = await import('@/lib/admin/ticketValues')
    expect(capacityFormValue(0)).toBe('')
  })

  it('positive seats show as the number', async () => {
    const { capacityFormValue } = await import('@/lib/admin/ticketValues')
    expect(capacityFormValue(12)).toBe('12')
  })
})
