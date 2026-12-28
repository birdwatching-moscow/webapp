import { z } from 'zod'

/** Pages that report browser errors. Anything else is dropped. */
export const CLIENT_ERROR_PAGES = ['login', 'checkout', 'checkout-return'] as const
export const CLIENT_ERROR_SOURCES = ['window-error', 'unhandled-rejection', 'checkout-widget', 'login-flow'] as const

export type ClientErrorPage = (typeof CLIENT_ERROR_PAGES)[number]
export type ClientErrorSource = (typeof CLIENT_ERROR_SOURCES)[number]

export const CLIENT_ERROR_MAX_BODY_BYTES = 4096
export const CLIENT_ERROR_MAX_LENGTH = { message: 300, stack: 2000, detail: 100, userAgent: 200 } as const

/** The «Номер обращения» shown to the buyer: BW- plus 4 chars. */
export const SUPPORT_REFERENCE_PATTERN = /^BW-[A-Z0-9]{4}$/

// Lengths are not capped here — over-long text is truncated, not rejected; the body size cap bounds it.
export const clientErrorSchema = z
  .object({
    page: z.enum(CLIENT_ERROR_PAGES),
    source: z.enum(CLIENT_ERROR_SOURCES),
    message: z.string().optional(),
    stack: z.string().optional(),
    errorRef: z.string().optional(),
    detail: z.string().optional(),
  })
  .strict()

export type ClientErrorReport = z.infer<typeof clientErrorSchema>

const URL_QUERY_OR_HASH = /(https?:\/\/[^\s?#]*)[?#]\S*/g
const EMAIL = /[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+/g
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi
const DIGIT_RUN = /\d{4,}/g

/** Removes query strings, emails, UUIDs and long digit runs (codes, ids), then truncates. */
export const redactClientText = (text: string, maxLength: number): string =>
  text
    .replace(URL_QUERY_OR_HASH, '$1')
    .replace(EMAIL, '[email]')
    .replace(UUID, '[id]')
    .replace(DIGIT_RUN, '[n]')
    .slice(0, maxLength)
