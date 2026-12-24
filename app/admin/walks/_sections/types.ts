export type Guide = { id: number; name: string }

export type TicketTypeRow = {
  key: string
  name: string
  priceRub: string
  capacity: string
  description: string
}

export function makeKey(): string {
  return Math.random().toString(36).slice(2)
}

export const MAX_TICKETS = 5

/** Query param set on the edit page right after «Создать черновик», to show the «Черновик создан» banner. */
export const DRAFT_CREATED_PARAM = 'created'
