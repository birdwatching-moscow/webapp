/**
 * Expeditions: «Мест осталось» must stay within 0…«Мест всего».
 * Shared by the expedition form (live check) and the save action (server check).
 */
export const spotsLeftError = (spotsLeft: number, totalSpots: number): string | null => {
  if (spotsLeft < 0) return 'Не может быть меньше 0'
  if (spotsLeft > totalSpots) return `Не может быть больше, чем мест всего (${totalSpots})`
  return null
}

/** The same error for the banner at the top of the form, where the field name is not next to it. */
export const withSpotsLeftLabel = (error: string): string =>
  `Мест осталось: ${error.charAt(0).toLowerCase()}${error.slice(1)}`

/**
 * Walks: total seats (sum of the ticket types' «Количество») can't drop below the tickets already sold.
 * Shared by the walk form (live check) and the save action (server check, under the walk row lock).
 */
export const capacityBelowSoldError = (capacity: number, soldTickets: number): string | null =>
  capacity < soldTickets ? `Мест всего (${capacity}) меньше, чем уже продано билетов (${soldTickets})` : null
