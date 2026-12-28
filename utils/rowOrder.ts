// Pure helpers for list positions — safe to import from Client Components.

export type RowOrder = { id: number; order: number }

/** Positions 1..n in the order the ids are given. */
export const idsToOrder = (ids: number[]): RowOrder[] => ids.map((id, index) => ({ id, order: index + 1 }))
