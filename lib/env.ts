import { z } from 'zod'
import { ROBOKASSA_HASH_ALGORITHMS, ROBOKASSA_MODES, ROBOKASSA_RECEIPT_TAXES } from '@/lib/constants'

export type RobokassaReceiptTax = (typeof ROBOKASSA_RECEIPT_TAXES)[number]

const isReceiptTax = (value: string): value is RobokassaReceiptTax =>
  (ROBOKASSA_RECEIPT_TAXES as readonly string[]).includes(value)

const ROBOKASSA_CREDENTIALS = ['ROBOKASSA_MERCHANT_LOGIN', 'ROBOKASSA_PASSWORD1', 'ROBOKASSA_PASSWORD2'] as const

const DEFAULT_APP_URL = 'http://localhost:3000'

const booleanFlag = (defaultValue: boolean) =>
  z
    .string()
    .optional()
    .transform((value) => (value === undefined ? defaultValue : value === 'true'))

const envSchema = z
  .object({
    ROBOKASSA_MODE: z.enum(ROBOKASSA_MODES).default('stub'),
    ROBOKASSA_MERCHANT_LOGIN: z.string().optional(),
    ROBOKASSA_PASSWORD1: z.string().optional(),
    ROBOKASSA_PASSWORD2: z.string().optional(),
    ROBOKASSA_HASH_ALGORITHM: z.enum(ROBOKASSA_HASH_ALGORITHMS).default('md5'),
    ROBOKASSA_VERIFY_IP: booleanFlag(true),
    ROBOKASSA_RECEIPT_ENABLED: booleanFlag(true),
    // Checked against ROBOKASSA_RECEIPT_TAXES below, only when receipts are enabled
    ROBOKASSA_RECEIPT_TAX: z.string().default('none').transform((value) => value as RobokassaReceiptTax),
    APP_ENV: z.string().optional(),
    APP_URL: z.string().default(DEFAULT_APP_URL),
  })
  .superRefine((value, ctx) => {
    if (value.ROBOKASSA_MODE === 'stub' && value.APP_ENV === 'production') {
      // In stub mode anyone can mark an order paid through the dev pay route.
      ctx.addIssue({
        code: 'custom',
        message: 'ROBOKASSA_MODE=stub is not allowed when APP_ENV=production',
        path: ['ROBOKASSA_MODE'],
      })
    }
    if (value.ROBOKASSA_MODE !== 'stub') {
      for (const name of ROBOKASSA_CREDENTIALS) {
        if (value[name]) continue
        ctx.addIssue({
          code: 'custom',
          message: `${name} is required when ROBOKASSA_MODE=${value.ROBOKASSA_MODE}`,
          path: [name],
        })
      }
    }
    if (value.ROBOKASSA_RECEIPT_ENABLED && !isReceiptTax(value.ROBOKASSA_RECEIPT_TAX)) {
      ctx.addIssue({
        code: 'custom',
        message: `ROBOKASSA_RECEIPT_TAX must be one of ${ROBOKASSA_RECEIPT_TAXES.join(', ')}`,
        path: ['ROBOKASSA_RECEIPT_TAX'],
      })
    }
  })

export type Env = z.infer<typeof envSchema>

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env)
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration: ${parsed.error.message}`)
  }
  return parsed.data
}

// NOTE: validated once at module load — mirrors the "no code changes to go live" requirement:
// switching ROBOKASSA_MODE to 'test' or 'live' without the login and passwords throws at startup,
// not on the first payment attempt.
export const env = loadEnv()
