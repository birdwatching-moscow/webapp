import { z } from 'zod'

export const CheckEmailResponseSchema = z.object({
  registered: z.boolean(),
})

export const ErrorResponseSchema = z.object({
  error: z.string(),
})

export const RateLimitErrorSchema = z.object({
  error: z.string(),
  retryAfterSeconds: z.number().optional(),
})

export const UnauthorizedResponseSchema = z.object({
  error: z.literal('Unauthorized'),
})

export const NotFoundResponseSchema = z.object({
  error: z.literal('Not found'),
})

/** lib/api/validate.ts: zod's flattened fieldErrors. */
export const ValidationErrorResponseSchema = z.object({
  error: z.literal('Validation failed'),
  issues: z.record(z.string(), z.array(z.string())),
})

/** POST /api/checkout: the signed Robokassa.StartPayment params; in stub mode also the dev page URL. */
export const CheckoutSuccessResponseSchema = z.object({
  orderId: z.uuid(),
  payment: z.object({
    mode: z.enum(['stub', 'test', 'live']),
    params: z.object({
      MerchantLogin: z.string().min(1),
      OutSum: z.string().regex(/^\d+\.\d{2}$/),
      InvId: z.string().regex(/^[1-9]\d*$/),
      Description: z.string().min(1).max(100),
      Culture: z.literal('ru'),
      Encoding: z.literal('utf-8'),
      ExpirationDate: z.string().min(1),
      Shp_orderId: z.uuid(),
      SignatureValue: z.string().min(1),
    }),
    stubUrl: z.string().startsWith('/dev/robokassa/').optional(),
  }),
})

export const CheckoutErrorCodeResponseSchema = z.object({
  code: z.enum(['CAPACITY_EXCEEDED', 'INVALID_TICKET_TYPE', 'PAYMENT_PROVIDER_UNAVAILABLE']),
})

export const OrderStatusResponseSchema = z.object({
  status: z.enum(['PENDING', 'AWAITING_PAYMENT', 'PAID', 'FAILED', 'EXPIRED']),
})

/** POST /api/auth/request-login-code: same answer for known and unknown emails, apart from `registered`. */
export const RequestLoginCodeResponseSchema = z.object({
  ok: z.literal(true),
  csrfToken: z.string().min(1),
  registered: z.boolean(),
})

export const RegisterResponseSchema = z.object({
  ok: z.literal(true),
  csrfToken: z.string().min(1),
})

/** Per-email limit on code requests (3 a minute). */
export const CodeRateLimitedSchema = z.object({
  error: z.literal('code_rate_limited'),
  retryAfterSeconds: z.number().positive(),
})

export const InvalidCsrfSchema = z.object({
  error: z.literal('invalid_csrf'),
})

export const VerifyLoginCodeSessionSchema = z.object({
  next: z.literal('session'),
})

/** POST /api/requests: the stored request. */
export const RequestCreatedSchema = z.object({
  id: z.uuid(),
})

/** POST /api/requests with the honeypot filled: looks like success, stores nothing. */
export const HoneypotAckSchema = z.object({
  id: z.literal('ok'),
})

export const ExpeditionNotFoundSchema = z.object({
  error: z.literal('Expedition not found'),
})

export type CheckEmailResponse = z.infer<typeof CheckEmailResponseSchema>
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>
export type UnauthorizedResponse = z.infer<typeof UnauthorizedResponseSchema>
export type NotFoundResponse = z.infer<typeof NotFoundResponseSchema>
export type ValidationErrorResponse = z.infer<typeof ValidationErrorResponseSchema>
export type CheckoutSuccessResponse = z.infer<typeof CheckoutSuccessResponseSchema>
export type CheckoutErrorCodeResponse = z.infer<typeof CheckoutErrorCodeResponseSchema>
export type OrderStatusResponse = z.infer<typeof OrderStatusResponseSchema>
export type RequestLoginCodeResponse = z.infer<typeof RequestLoginCodeResponseSchema>
export type RegisterResponse = z.infer<typeof RegisterResponseSchema>
export type CodeRateLimited = z.infer<typeof CodeRateLimitedSchema>
