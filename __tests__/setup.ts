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

// jsdom converts FormData bodies to ReadableStream immediately in the Request
// constructor, but formData() cannot parse it back when File objects are involved.
// Store the original FormData and return it directly to avoid the hang.
if (typeof globalThis.Request !== 'undefined') {
  const NativeRequest = globalThis.Request
  class PatchedRequest extends NativeRequest {
    private readonly _rawFormData: FormData | null
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      super(input, init)
      this._rawFormData = init?.body instanceof FormData ? init.body : null
    }
    formData(): Promise<FormData> {
      if (this._rawFormData) return Promise.resolve(this._rawFormData)
      return super.formData()
    }
  }
  globalThis.Request = PatchedRequest as unknown as typeof globalThis.Request
}
