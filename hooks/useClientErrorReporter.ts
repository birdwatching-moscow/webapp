'use client'

import { useEffect } from 'react'
import { reportClientError } from '@/lib/api/reportClientError'
import type { ClientErrorPage } from '@/lib/validation/clientError'

const errorText = (value: unknown): { message: string; stack?: string } =>
  value instanceof Error ? { message: value.message, stack: value.stack } : { message: String(value) }

/**
 * While mounted and enabled, reports uncaught errors and unhandled promise rejections
 * on this page. Sends only the given page name and the error text — never the URL.
 */
export const useClientErrorReporter = (page: ClientErrorPage, enabled: boolean): void => {
  useEffect(() => {
    if (!enabled) return

    const onError = (event: ErrorEvent) => {
      const { message, stack } = event.error instanceof Error ? errorText(event.error) : { message: event.message, stack: undefined }
      reportClientError({ page, source: 'window-error', message, stack })
    }
    const onRejection = (event: PromiseRejectionEvent) => {
      reportClientError({ page, source: 'unhandled-rejection', ...errorText(event.reason) })
    }

    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    return () => {
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRejection)
    }
  }, [page, enabled])
}
