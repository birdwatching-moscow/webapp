// Helpers for the ROBOKASSA_MODE=stub payment flow. No Playwright runtime import: Vitest tests this file.

const CHECKOUT = '/api/checkout'
const STUB_CANCEL = '/api/dev/robokassa/cancel'
const STUB_PAGE = /^\/dev\/robokassa\/(\d+)$/
// stubUrl is same-origin and relative; any base resolves it
const URL_BASE = 'http://localhost'

const HTTP_TOO_MANY_REQUESTS = 429
const MAX_RETRIES = 2
const MAX_WAIT_SECONDS = 65
const DEFAULT_WAIT_SECONDS = 60
const MS_PER_SECOND = 1000

type ResponseLike = { status(): number; headers(): Record<string, string> }
type RequestOptions = { data: unknown; headers?: Record<string, string> }
type PostClient<R extends ResponseLike> = { post(url: string, options: RequestOptions): Promise<R> }

export type StubPayment = { invId: string; orderId: string; amount: string }

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * POST /api/checkout, waiting out the 10-per-minute rate limit (keyed by user, counting invalid
 * requests too) instead of failing: the API suite makes more calls than that per user.
 */
export async function postCheckout<R extends ResponseLike>(
  client: PostClient<R>,
  options: RequestOptions,
  { sleep = wait }: { sleep?: (ms: number) => Promise<void> } = {},
): Promise<R> {
  let res = await client.post(CHECKOUT, options)
  for (let retry = 1; res.status() === HTTP_TOO_MANY_REQUESTS; retry++) {
    const retryAfter = res.headers()['retry-after']
    if (retry > MAX_RETRIES) {
      throw new Error(`POST ${CHECKOUT} still rate-limited after ${MAX_RETRIES} retries (Retry-After: ${retryAfter}s)`)
    }
    const seconds = Number(retryAfter) || DEFAULT_WAIT_SECONDS
    await sleep(Math.min(seconds, MAX_WAIT_SECONDS) * MS_PER_SECOND)
    res = await client.post(CHECKOUT, options)
  }
  return res
}

/** The payment the stub page URL (/dev/robokassa/<invId>?orderId=…&amount=…, relative or absolute) stands for. */
export function parseStubPaymentUrl(url: string): StubPayment {
  const parsed = new URL(url, URL_BASE)
  const invId = STUB_PAGE.exec(parsed.pathname)?.[1]
  const orderId = parsed.searchParams.get('orderId')
  const amount = parsed.searchParams.get('amount')
  if (!invId || !orderId || !amount) throw new Error(`Not a stub payment URL: ${url}`)
  return { invId, orderId, amount }
}

/** Presses the stub page's «Отменить» through its route: the order becomes FAILED and its seats are free again. */
export async function cancelStubPayment<R extends ResponseLike>(
  client: PostClient<R>,
  { invId, orderId }: StubPayment,
): Promise<void> {
  const res = await client.post(STUB_CANCEL, { data: { invId, orderId } })
  if (res.status() !== 200) throw new Error(`Cancelling stub invoice ${invId} failed with ${res.status()}`)
}
