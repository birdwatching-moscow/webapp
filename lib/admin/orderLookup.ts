/** A BW code is 4 hex chars, so it can match many orders; the list shows the newest ones. */
export const MAX_REF_MATCHES = 20

export type OrderQuery =
  | { kind: 'empty' }
  | { kind: 'invalid' }
  | { kind: 'id'; id: string }
  | { kind: 'ref'; suffix: string }

const ORDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const SUPPORT_REF = /^bw-?([0-9a-f]{4})$/

/** What an admin typed into the order search: a full order id, a BW-XXXX reference, or neither. */
export const parseOrderQuery = (raw: string | undefined): OrderQuery => {
  const value = (raw ?? '').trim().toLowerCase()
  if (value === '') return { kind: 'empty' }
  if (ORDER_ID.test(value)) return { kind: 'id', id: value }
  const ref = SUPPORT_REF.exec(value)
  return ref ? { kind: 'ref', suffix: ref[1] } : { kind: 'invalid' }
}

export const isOrderId = (value: string): boolean => ORDER_ID.test(value)
