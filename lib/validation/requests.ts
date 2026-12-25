import { z } from 'zod'
import { emailField } from '@/lib/validation/fields'
import { MAX_EMAIL, MAX_NAME } from '@/lib/constants'
import { AUTH_ERRORS } from '@/lib/auth-errors'
import { CONTACT_FORM_LABELS } from '@/lib/contact-form-labels'
import { pluralRu } from '@/utils/pluralRu'
import { toMoscowDatetimeLocal } from '@/lib/moscowTime'
import {
  ACCOMMODATION_VALUES,
  BIRDID_FORM_LABELS,
  BIRDID_LATIN_NAME_MAX,
  BIRDID_MIN_BIRTH_DATE,
  BIRDID_PHONE_MAX_DIGITS,
  BIRDID_PHONE_MIN_DIGITS,
  BIRDID_SHORT_ANSWER_MAX,
  CAR_VALUES,
  YES_NO_VALUES,
} from '@/lib/birdid-application'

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

// ── BirdID application ──────────────────────────────────────────────────────
// Each answer reports exactly one message (required → too long → format), so the server's 400 and
// the browser form, which runs this same schema, show the same text.

const SYMBOL_FORMS: [string, string, string] = ['символ', 'символа', 'символов']
const tooLong = (max: number): string => CONTACT_FORM_LABELS.tooLong(pluralRu(max, SYMBOL_FORMS))

const REQUIRED = BIRDID_FORM_LABELS.required
const requiredError = { error: REQUIRED }

/** Trimmed text answer: required, at most `max` chars, then an optional format check. */
const answer = (max: number, formatError?: (value: string) => string | null) =>
  z.string(requiredError).trim().superRefine((value, ctx) => {
    const message = !value ? REQUIRED : value.length > max ? tooLong(max) : formatError?.(value) ?? null
    if (message) ctx.addIssue({ code: 'custom', message })
  })

const LATIN_NAME_PATTERN = /^[A-Za-z][A-Za-z .'-]*$/
const PHONE_PATTERN = /^[\d\s+()-]+$/
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const DATE_PART_LENGTH = 10

const phoneError = (value: string): string | null => {
  const digits = value.replace(/\D/g, '').length
  return PHONE_PATTERN.test(value) && digits >= BIRDID_PHONE_MIN_DIGITS && digits <= BIRDID_PHONE_MAX_DIGITS
    ? null
    : BIRDID_FORM_LABELS.phoneInvalid
}

const isRealDate = (iso: string): boolean => {
  const date = new Date(`${iso}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, DATE_PART_LENGTH) === iso
}

/** ISO strings of the same shape compare as dates. */
const birthDateError = (value: string): string | null => {
  if (!ISO_DATE_PATTERN.test(value) || !isRealDate(value)) return BIRDID_FORM_LABELS.dateInvalid
  if (value < BIRDID_MIN_BIRTH_DATE) return BIRDID_FORM_LABELS.dateTooEarly
  const moscowToday = toMoscowDatetimeLocal(new Date()).slice(0, DATE_PART_LENGTH)
  return value < moscowToday ? null : BIRDID_FORM_LABELS.dateNotPast
}

const emailAnswer = answer(MAX_EMAIL, value => (emailField.safeParse(value).success ? null : AUTH_ERRORS.emailInvalid))
  .transform(v => v.toLowerCase())

const birdIdFields = {
  email:          emailAnswer,
  name:           answer(MAX_REQUEST_NAME),
  latinName:      answer(BIRDID_LATIN_NAME_MAX, v => (LATIN_NAME_PATTERN.test(v) ? null : BIRDID_FORM_LABELS.latinOnly)),
  birthDate:      answer(BIRDID_SHORT_ANSWER_MAX, birthDateError),
  phone:          answer(BIRDID_SHORT_ANSWER_MAX, phoneError),
  education:      answer(BIRDID_SHORT_ANSWER_MAX),
  profession:     answer(BIRDID_SHORT_ANSWER_MAX),
  city:           answer(BIRDID_SHORT_ANSWER_MAX),
  motivation:     answer(MAX_REQUEST_MESSAGE),
  birdExperience: answer(MAX_REQUEST_MESSAGE),
  car:            z.enum(CAR_VALUES, requiredError),
  accommodation:  z.array(z.enum(ACCOMMODATION_VALUES, requiredError), requiredError).superRefine((values, ctx) => {
    if (values.length === 0) ctx.addIssue({ code: 'custom', message: REQUIRED })
    else if (new Set(values).size !== values.length) ctx.addIssue({ code: 'custom', message: BIRDID_FORM_LABELS.duplicateOption })
  }),
  binoculars:     z.enum(YES_NO_VALUES, requiredError),
  homework:       z.enum(YES_NO_VALUES, requiredError),
  source:         answer(BIRDID_SHORT_ANSWER_MAX),
  readiness:      answer(MAX_REQUEST_MESSAGE),
  about:          answer(MAX_REQUEST_MESSAGE),
}

/** The 17 answers alone: the browser form validates with this before sending. */
export const birdIdApplicationSchema = z.object(birdIdFields).strict()

const birdIdRequestSchema = z
  .object({
    type: z.literal('BIRDID'),
    ...birdIdFields,
    ...honeypot,
  })
  .strict()

export type BirdIdRequestBody = z.infer<typeof birdIdRequestSchema>

export const requestBodySchema = z.discriminatedUnion('type', [
  expeditionRequestSchema,
  certificateRequestSchema,
  questionRequestSchema,
  privateRequestSchema('PRIVATE_WALK'),
  privateRequestSchema('PRIVATE_CONSULTATION'),
  privateRequestSchema('PRIVATE_LECTURE'),
  birdIdRequestSchema,
])
