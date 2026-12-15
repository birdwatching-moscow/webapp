import type { Page, Route } from '@playwright/test'

// Page health for the "no browser errors" checks (e2e-p2). Requests to other origins are answered
// locally and never sent, but only when they are on this exact allowlist; anything else is aborted and
// reported. With third parties out of the way, any console error or uncaught exception is a real one,
// so no message is ever filtered. No DB or seed imports: the smoke project (also run on staging) uses it.

/** What the pages really load from other origins (a subset of the CSP in middleware.ts). */
const ALLOWED_THIRD_PARTIES: readonly { host: string; resourceType: string }[] = [
  { host: 'fonts.googleapis.com', resourceType: 'stylesheet' }, // @import in app/globals.css
  { host: 'music.yandex.ru', resourceType: 'document' }, // podcast iframe on the home page
  { host: 'embed.podcasts.apple.com', resourceType: 'document' }, // the same, outside Russia's time zones
]

const EMPTY_HTML = '<!doctype html><html><head><title>stub</title></head><body></body></html>'
const HTTP_OK = 200
const SCROLL_STEP_PX = 600

export type StubResponse = { status: number; contentType: string; body: string }

export type PageHealth = {
  /** Scrolls to the bottom so lazy iframes and images load, then waits for the load event. */
  settle(): Promise<void>
  /** Console errors, uncaught exceptions and blocked third-party requests seen so far. */
  problems(): string[]
}

/** data: and blob: URLs never leave the browser. */
export function isThirdParty(url: string, baseURL: string): boolean {
  const { protocol, origin } = new URL(url)
  if (protocol === 'data:' || protocol === 'blob:') return false
  return origin !== new URL(baseURL).origin
}

export function isAllowedThirdParty(url: string, resourceType: string): boolean {
  const { protocol, hostname } = new URL(url)
  return (
    protocol === 'https:' &&
    ALLOWED_THIRD_PARTIES.some((allowed) => allowed.host === hostname && allowed.resourceType === resourceType)
  )
}

export function stubResponseFor(resourceType: string): StubResponse {
  return resourceType === 'stylesheet'
    ? { status: HTTP_OK, contentType: 'text/css', body: '' }
    : { status: HTTP_OK, contentType: 'text/html', body: EMPTY_HTML }
}

export async function watchPage(page: Page, baseURL: string): Promise<PageHealth> {
  const found: string[] = []

  await page.context().route('**/*', async (route: Route) => {
    const request = route.request()
    const url = request.url()
    if (!isThirdParty(url, baseURL)) {
      await route.fallback()
      return
    }
    if (isAllowedThirdParty(url, request.resourceType())) {
      await route.fulfill(stubResponseFor(request.resourceType()))
      return
    }
    found.push(`third-party ${request.resourceType()} not allowed: ${url}`)
    await route.abort('blockedbyclient')
  })

  page.on('console', (message) => {
    if (message.type() === 'error') found.push(`console error: ${message.text()} (${message.location().url})`)
  })
  page.on('pageerror', (error) => found.push(`uncaught: ${error.message}`))

  return {
    async settle() {
      await page.evaluate(async (step) => {
        for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
          window.scrollTo(0, y)
          await new Promise(requestAnimationFrame)
        }
        window.scrollTo(0, document.documentElement.scrollHeight)
      }, SCROLL_STEP_PX)
      await page.waitForLoadState('load')
    },
    problems: () => [...found],
  }
}
