import { afterEach, beforeEach } from 'vitest'
import { cleanup } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

afterEach(cleanup)

// The in-memory rate limiter is module state: without a reset, route tests that
// call one endpoint many times from the same IP would start getting 429s.
// Files that mock '@/lib/rateLimit' get the mock, which may not define the reset —
// and vitest's mock proxy throws on reading a missing export, so check with `in`.
const RESET_EXPORT = '_resetStoreForTesting'
beforeEach(async () => {
  const rateLimit: Record<string, unknown> = await import('@/lib/rateLimit')
  const reset = RESET_EXPORT in rateLimit ? rateLimit[RESET_EXPORT] : undefined
  if (typeof reset === 'function') reset()
})

// A jsdom FormData body cannot go through the native Request constructor: with File
// entries, formData() cannot parse the stream back (it hangs), and since jsdom 31.3
// vitest's conversion of the body throws "cannot read the bytes of a jsdom Blob".
// Keep the FormData out of the constructor and hand back the original from formData().
if (typeof globalThis.Request !== 'undefined') {
  const NativeRequest = globalThis.Request
  class PatchedRequest extends NativeRequest {
    private readonly _rawFormData: FormData | null
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      const rawFormData = init?.body instanceof FormData ? init.body : null
      super(input, rawFormData ? { ...init, body: undefined } : init)
      this._rawFormData = rawFormData
    }
    formData(): Promise<FormData> {
      if (this._rawFormData) return Promise.resolve(this._rawFormData)
      return super.formData()
    }
  }
  globalThis.Request = PatchedRequest as unknown as typeof globalThis.Request
}
