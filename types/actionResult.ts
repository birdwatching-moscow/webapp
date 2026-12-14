export type ActionFailure = { ok: false; error: string }

/**
 * What a server action returns. Expected failures come back as values: Next.js replaces a thrown
 * error's message with a generic one in production, so the admin would never see the reason.
 */
export type ActionResult<T extends object = object> = ({ ok: true } & T) | ActionFailure
