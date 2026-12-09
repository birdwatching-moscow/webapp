/** Shared by the admin form (client) and the reminder job (server) — keep free of server imports. */
export const DEFAULT_REMINDER_DAYS = 1
export const MAX_REMINDER_DAYS = 5
export const REMINDER_DAYS_OPTIONS = Array.from({ length: MAX_REMINDER_DAYS }, (_, i) => i + 1)
