import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requestLoginCodeSchema } from '@/lib/validation/auth'
import { generateLoginCode, hashLoginCode } from '@/lib/login-code'
import { sendMail } from '@/lib/mail'
import { LOGIN_CODE_TTL_MS, HTTP_STATUS_TOO_MANY_REQUESTS } from '@/lib/constants'
import { validateRequest } from '@/lib/api/validate'
import { checkRateLimit, checkEmailCodeRateLimit } from '@/lib/rateLimit'
import { generateLoginCsrfToken } from '@/lib/auth/csrf'
import { trackEmailRequestPerIp } from '@/lib/monitoring'
import { createAppLogger } from '@/lib/appLogger'
import { getClientIp } from '@/lib/clientIp'

const log = createAppLogger('auth:login-code')

const SAFE_RESPONSE = { ok: true }

export async function POST(req: Request) {
  const ip = getClientIp(req)

  const rateLimit = await checkRateLimit(ip, 'sendCode')
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests' },
      { status: HTTP_STATUS_TOO_MANY_REQUESTS, headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) } }
    )
  }

  const result = await validateRequest(req, requestLoginCodeSchema)
  if (!result.success) {
    return result.response
  }

  const { email } = result.data

  const emailRateLimit = checkEmailCodeRateLimit(email)
  if (!emailRateLimit.allowed) {
    return NextResponse.json(
      { error: 'code_rate_limited', retryAfterSeconds: emailRateLimit.retryAfterSeconds },
      { status: HTTP_STATUS_TOO_MANY_REQUESTS, headers: { 'Retry-After': String(emailRateLimit.retryAfterSeconds) } }
    )
  }

  trackEmailRequestPerIp(ip, email).catch((err) =>
    log.error('trackEmailRequestPerIp failed', { err })
  )

  let registered = false

  try {
    const user = await prisma.user.findFirst({
      where: { email, deletedAt: null },
    })

    if (user && !user.blockedAt) {
      // One active code per email, mirroring the password-reset invalidation
      await prisma.loginCode.deleteMany({
        where: { email, usedAt: null },
      })

      const code = generateLoginCode()

      if (process.env.NODE_ENV === 'development') {
        console.log(`[dev] login code for ${email}: ${code} | referer: ${req.headers.get('referer') ?? 'none'}`)
      }

      await prisma.loginCode.create({
        data: {
          email,
          codeHash: hashLoginCode(code),
          expiresAt: new Date(Date.now() + LOGIN_CODE_TTL_MS),
        },
      })

      await sendMail({
        to: email,
        kind: 'login-code',
        data: { code },
      })

      registered = true
    }
  } catch (err) {
    log.error('POST /api/auth/request-login-code failed', { err })
  }

  let csrfToken: string | undefined
  try {
    csrfToken = generateLoginCsrfToken(email)
  } catch (err) {
    log.error('csrf token generation failed', { err })
  }

  return NextResponse.json({ ...SAFE_RESPONSE, csrfToken, registered })
}
