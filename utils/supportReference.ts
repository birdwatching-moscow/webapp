const SUPPORT_REFERENCE_PREFIX = 'BW-'
const SUPPORT_REFERENCE_LENGTH = 4

/**
 * The «Номер обращения» a buyer sees when payment fails: BW- plus the last 4 hex chars
 * of the order id. Not unique — /admin/orders lists every order it matches.
 */
export const makeSupportReference = (orderId: string): string =>
  SUPPORT_REFERENCE_PREFIX + orderId.replace(/-/g, '').slice(-SUPPORT_REFERENCE_LENGTH).toUpperCase()
