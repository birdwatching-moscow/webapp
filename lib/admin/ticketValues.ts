/**
 * Walks and expeditions: a ticket type's price and quantity, when entered, must be greater than 0.
 * Shared by the ticket section (live check), the forms (block create / save) and the actions (server check).
 */

export const TICKET_ZERO_ERROR = 'Цена и количество билета должны быть больше 0'
export const TICKET_ZERO_PRICE_ERROR = 'Цена билета должна быть больше 0'
export const TICKET_ZERO_CAPACITY_PUBLISH_ERROR = 'Нельзя опубликовать: количество билетов каждого типа должно быть больше 0'

/** A form value that was entered and is not above 0. An empty value is not «zero»: drafts may leave it blank. */
export const ticketFieldIsZero = (value: string): boolean => {
  if (value.trim() === '') return false
  const n = Number(value)
  return !Number.isNaN(n) && n <= 0
}

/** Form check over the ticket rows: any entered price or quantity of 0 or less. */
export const ticketRowZeroError = (rows: { priceRub: string; capacity: string }[]): string | null =>
  rows.some(r => ticketFieldIsZero(r.priceRub) || ticketFieldIsZero(r.capacity)) ? TICKET_ZERO_ERROR : null

/** Server check on create / save: a price, when set, must be above 0. Null means «not set yet» (drafts). */
export const ticketTypesZeroPriceError = (types: { priceKopecks: number | null }[]): string | null =>
  types.some(t => t.priceKopecks !== null && t.priceKopecks <= 0) ? TICKET_ZERO_PRICE_ERROR : null

/**
 * Server check on publish: every ticket type needs seats. Not checked on save, because the forms send
 * an empty «Количество» as 0 and a draft may leave it blank.
 */
export const ticketTypesZeroCapacityError = (types: { capacity: number }[]): string | null =>
  types.some(t => t.capacity <= 0) ? TICKET_ZERO_CAPACITY_PUBLISH_ERROR : null

/** Stored seats → form value. Drafts store an empty «Количество» as 0, so 0 shows as empty, not as a blocking 0. */
export const capacityFormValue = (capacity: number): string => (capacity > 0 ? String(capacity) : '')
