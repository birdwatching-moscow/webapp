import type { NextRequest } from 'next/server'
import { handlers } from '@/lib/auth'
import { enforceSignInRateLimit } from '@/lib/api/withRateLimit'

/** Credential sign-in posts here; signout/session/csrf posts are not limited. */
const SIGN_IN_PATH_PREFIX = '/api/auth/callback/'

export const { GET } = handlers

export const POST = async (req: NextRequest): Promise<Response> => {
  const isSignIn = new URL(req.url).pathname.startsWith(SIGN_IN_PATH_PREFIX)
  const rateLimited = isSignIn ? await enforceSignInRateLimit(req) : null
  return rateLimited ?? handlers.POST(req)
}
