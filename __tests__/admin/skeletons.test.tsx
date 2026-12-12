import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ComponentType } from 'react'
import { render, screen } from '@testing-library/react'
import { AdminTableSkeleton } from '@/components/admin/skeleton/AdminTableSkeleton'
import { AdminPageSkeleton } from '@/components/admin/skeleton/AdminPageSkeleton'
import AdminLoading from '@/app/admin/loading'
import WalksLoading from '@/app/admin/walks/loading'
import ExpeditionsLoading from '@/app/admin/expeditions/loading'
import RequestsLoading from '@/app/admin/requests/loading'
import UsersLoading from '@/app/admin/users/loading'
import OrdersLoading from '@/app/admin/orders/loading'

const LOADING_TEXT = 'Загрузка…'
const SKELETON_CSS = join(process.cwd(), 'components/admin/skeleton/skeleton.module.css')
const LAYOUT_PROPS = /(^|[\s;{])(width|height|top|left|right|bottom|inset|margin[\w-]*|padding[\w-]*)\s*:/

/** Bodies of every `@keyframes` block (brace-matched, so nested percentage blocks are included). */
const keyframeBodies = (css: string): string[] => {
  const bodies: string[] = []
  const re = /@keyframes[^{]*\{/g
  let m: RegExpExecArray | null
  while ((m = re.exec(css)) !== null) {
    let depth = 1
    let i = re.lastIndex
    while (i < css.length && depth > 0) {
      if (css[i] === '{') depth++
      if (css[i] === '}') depth--
      i++
    }
    bodies.push(css.slice(re.lastIndex, i - 1))
  }
  return bodies
}

const expectBusyAndAnnounced = (container: HTMLElement) => {
  expect(container.querySelector('[aria-busy="true"]')).not.toBeNull()
  expect(screen.getByRole('status')).toHaveTextContent(LOADING_TEXT)
}

describe('skeleton components (C7)', () => {
  it.each<[string, ComponentType]>([
    ['AdminTableSkeleton', AdminTableSkeleton],
    ['AdminPageSkeleton', AdminPageSkeleton],
  ])('%s is aria-busy and announces «Загрузка…»', (_, Skeleton) => {
    const { container } = render(<Skeleton />)
    expectBusyAndAnnounced(container)
  })

  it('AdminTableSkeleton renders placeholder rows', () => {
    const { container } = render(<AdminTableSkeleton />)
    expect(container.querySelectorAll('[data-skeleton-row]').length).toBeGreaterThan(0)
  })

  it('animates only opacity/transform: no layout properties inside @keyframes', () => {
    const css = readFileSync(SKELETON_CSS, 'utf8')
    const bodies = keyframeBodies(css)
    expect(bodies.length).toBeGreaterThan(0)
    for (const body of bodies) expect(body).not.toMatch(LAYOUT_PROPS)
  })

  it('turns the animation off under prefers-reduced-motion', () => {
    const css = readFileSync(SKELETON_CSS, 'utf8')
    expect(css).toMatch(/@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)\s*\{[\s\S]*?animation:\s*none/)
  })
})

describe('route loading.tsx files render the neutral page skeleton (C8)', () => {
  it.each<[string, ComponentType]>([
    ['app/admin/loading.tsx', AdminLoading],
    ['app/admin/walks/loading.tsx', WalksLoading],
    ['app/admin/expeditions/loading.tsx', ExpeditionsLoading],
    ['app/admin/requests/loading.tsx', RequestsLoading],
    ['app/admin/users/loading.tsx', UsersLoading],
    ['app/admin/orders/loading.tsx', OrdersLoading],
  ])('%s', (_, Loading) => {
    const { container } = render(<Loading />)
    expectBusyAndAnnounced(container)
    // Neutral: also shown on [id]/new child routes, so it must not look like a table.
    expect(container.querySelector('table')).toBeNull()
    expect(container.querySelector('[data-skeleton-row]')).toBeNull()
  })
})
