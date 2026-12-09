'use client'

import { useSyncExternalStore } from 'react'

const readTimeZone = (): string | null => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return null
  }
}

// The time zone never changes during a visit — nothing to subscribe to
const subscribe = () => () => {}
const serverTimeZone = (): string | null => null

/** IANA zone of the viewer's browser; `null` on the server and during hydration. */
export const useBrowserTimeZone = (): string | null =>
  useSyncExternalStore(subscribe, readTimeZone, serverTimeZone)
