'use client'

import { useEffect, useState } from 'react'
import { pickActiveSection } from '@/utils/activeSection'

/** A section counts as "current" once its top is within this distance of the viewport top. */
const ACTIVE_SECTION_OFFSET_PX = 120
/** Sub-pixel scroll positions: treat "almost at the bottom" as the bottom. */
const BOTTOM_TOLERANCE_PX = 2

/** Id of the section the reader is currently looking at, updated while scrolling. */
export const useActiveSection = (ids: string[]): string | null => {
  const [active, setActive] = useState<string | null>(ids[0] ?? null)
  const idsKey = ids.join('|')

  useEffect(() => {
    const sectionIds = idsKey ? idsKey.split('|') : []
    let frame = 0

    const update = () => {
      frame = 0
      const positions = sectionIds.flatMap(id => {
        const el = document.getElementById(id)
        return el ? [{ id, top: el.getBoundingClientRect().top }] : []
      })
      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - BOTTOM_TOLERANCE_PX
      const next = pickActiveSection(positions, ACTIVE_SECTION_OFFSET_PX, atBottom)
      if (next) setActive(next)
    }

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }

    // No measurement on mount: the page opens at the top (first section, the
    // initial state). Anchor jumps and restored scroll positions fire `scroll`.
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [idsKey])

  return active
}
