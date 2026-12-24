import { env } from '@/lib/env'
import { ROBOKASSA_STUB_MERCHANT_LOGIN, ROBOKASSA_STUB_PASSWORD1, ROBOKASSA_STUB_PASSWORD2 } from './stub'

export interface RobokassaCredentials {
  login: string
  password1: string
  password2: string
}

/**
 * Merchant login and passwords for the current mode: the fixed stub values in `stub`, otherwise the
 * env values (in `test` mode these are the cabinet's TEST passwords). lib/env.ts already refuses
 * test/live without them, so the empty-string fallback is never used at runtime.
 */
export function getRobokassaCredentials(): RobokassaCredentials {
  if (env.ROBOKASSA_MODE === 'stub') {
    return { login: ROBOKASSA_STUB_MERCHANT_LOGIN, password1: ROBOKASSA_STUB_PASSWORD1, password2: ROBOKASSA_STUB_PASSWORD2 }
  }
  return {
    login: env.ROBOKASSA_MERCHANT_LOGIN ?? '',
    password1: env.ROBOKASSA_PASSWORD1 ?? '',
    password2: env.ROBOKASSA_PASSWORD2 ?? '',
  }
}
