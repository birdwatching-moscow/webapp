import { z } from 'zod'
import { emailField } from '@/lib/validation/fields'
import { MAX_NAME } from '@/lib/constants'

export const MAX_REQUEST_NAME    = MAX_NAME
export const MAX_REQUEST_MESSAGE = 2000

const baseName    = z.string().min(1).max(MAX_REQUEST_NAME)
const baseEmail   = emailField
const baseMessage = z.string().min(1).max(MAX_REQUEST_MESSAGE)

const honeypot = { _hp: z.string().optional() }

const expeditionRequestSchema = z
  .object({
    type:         z.literal('EXPEDITION'),
    expeditionId: z.string().uuid().optional(),
    name:         baseName,
    email:        baseEmail,
    message:      z.string().max(MAX_REQUEST_MESSAGE).optional().transform(v => (v === '' ? undefined : v)),
    isWaitlist:   z.boolean().optional(),
    ...honeypot,
  })
  .strict()

const certificateRequestSchema = z
  .object({
    type:    z.literal('CERTIFICATE'),
    name:    baseName,
    email:   baseEmail,
    message: baseMessage,
    ...honeypot,
  })
  .strict()

const questionRequestSchema = z
  .object({
    type:    z.literal('QUESTION'),
    name:    baseName,
    email:   baseEmail,
    message: baseMessage,
    ...honeypot,
  })
  .strict()

/** Walk, consultation and lecture requests share one shape: message required, no expedition. */
const privateRequestSchema = <T extends 'PRIVATE_WALK' | 'PRIVATE_CONSULTATION' | 'PRIVATE_LECTURE'>(type: T) =>
  z
    .object({
      type:    z.literal(type),
      name:    baseName,
      email:   baseEmail,
      message: baseMessage,
      ...honeypot,
    })
    .strict()

export const requestBodySchema = z.discriminatedUnion('type', [
  expeditionRequestSchema,
  certificateRequestSchema,
  questionRequestSchema,
  privateRequestSchema('PRIVATE_WALK'),
  privateRequestSchema('PRIVATE_CONSULTATION'),
  privateRequestSchema('PRIVATE_LECTURE'),
])
