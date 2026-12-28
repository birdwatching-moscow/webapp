/** A route-segment id that must be a positive integer, or null. Rejects "1.5", "abc", "0", "-1", "reorder". */
export const parsePositiveIntId = (raw: string): number | null => {
  if (!/^\d+$/.test(raw)) return null
  const id = Number(raw)
  return Number.isSafeInteger(id) && id > 0 ? id : null
}
