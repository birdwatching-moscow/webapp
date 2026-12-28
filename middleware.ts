import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { attributionCookieFor, parseAttribution } from '@/lib/attribution/capture'
import { recordVisit } from '@/lib/attribution/visits'
import { getClientIp } from '@/lib/clientIp'
import { ATTRIBUTION_COOKIE_MAX_AGE_SECONDS, ATTRIBUTION_COOKIE_NAME } from '@/lib/attribution/constants'
import { safeRedirect } from '@/utils/safeRedirect'
import { isAdmin } from '@/lib/auth/permissions'
import { ROUTES } from '@/utils/routes'
import { ADMIN_PATH_PREFIX, AUTH_PAGE_PATHS, CALLBACK_URL_PARAM, LOGIN_PATH, PROTECTED_PATH_PREFIXES, RETURN_URL_PARAM } from '@/lib/constants'

/**
 * First-touch order source (order-source-tracking): remember the visitor's UTM marks / foreign referrer
 * host in a first-party cookie, read back at checkout. Only on page responses that pass every guard above.
 */
const setAttributionCookie = (
  req: { method?: string; nextUrl: URL; headers: Headers },
  response: NextResponse,
): void => {
  const value = attributionCookieFor({ method: req.method, url: req.nextUrl, headers: req.headers })
  if (value === null) return
  response.cookies.set(ATTRIBUTION_COOKIE_NAME, value, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: ATTRIBUTION_COOKIE_MAX_AGE_SECONDS,
    secure: process.env.NODE_ENV === 'production',
  })
  countVisit(value, req.headers)
}

/**
 * visitor-conversion: +1 visitor for this source, exactly when the cookie is first written.
 * Fire-and-forget — never awaited, and no failure of it can reach the response.
 */
const countVisit = (cookieValue: string, headers: Headers): void => {
  try {
    const attribution = parseAttribution(cookieValue)
    if (attribution) void recordVisit(attribution, getClientIp({ headers })).catch(() => {})
  } catch {
    // recordVisit logs its own failures; a synchronous throw must not break the page either
  }
}

export default auth((req) => {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64')
  const isDev = process.env.NODE_ENV === 'development'

  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline' https://api.fontshare.com https://fonts.googleapis.com",
    "font-src 'self' https://api.fontshare.com https://cdn.fontshare.com https://fonts.gstatic.com",
    "img-src 'self' data: blob: https://flagcdn.com https://upload.wikimedia.org https://unpkg.com https://storage.yandexcloud.net",
    "connect-src 'self'",
    // auth.robokassa.ru: the payment iframe. Its script needs no host: our nonce'd code adds it ('strict-dynamic').
    "frame-src 'self' https://music.yandex.ru https://embed.podcasts.apple.com https://auth.robokassa.ru",
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')

  const { pathname } = req.nextUrl
  const session = req.auth
  const isLoggedIn = Boolean(session)

  const isUnder = (prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`)

  if (!isLoggedIn && PROTECTED_PATH_PREFIXES.some(isUnder)) {
    const loginUrl = req.nextUrl.clone()
    loginUrl.pathname = LOGIN_PATH
    loginUrl.searchParams.set(RETURN_URL_PARAM, pathname)
    return NextResponse.redirect(loginUrl)
  }

  if (session && !isAdmin(session.user.role) && isUnder(ADMIN_PATH_PREFIX)) {
    return NextResponse.redirect(new URL(ROUTES.home, req.url))
  }

  if (isLoggedIn && (AUTH_PAGE_PATHS as readonly string[]).includes(pathname)) {
    const returnUrl =
      req.nextUrl.searchParams.get(RETURN_URL_PARAM) ?? req.nextUrl.searchParams.get(CALLBACK_URL_PARAM)
    return NextResponse.redirect(new URL(safeRedirect(returnUrl), req.url))
  }

  const requestHeaders = new Headers(req.headers)
  requestHeaders.set('x-nonce', nonce)
  requestHeaders.set('content-security-policy', csp)

  const response = NextResponse.next({ request: { headers: requestHeaders } })
  response.headers.set('content-security-policy', csp)
  setAttributionCookie(req, response)

  return response
})

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|_next/webpack-hmr|favicon\\.ico).*)'],
  runtime: 'nodejs',
}
