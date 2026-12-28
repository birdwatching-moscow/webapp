import { describe, it, expect } from 'vitest'
import { readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import {
  DETAIL_PAGES,
  LEGACY_REDIRECTS,
  NON_PUBLIC_ROUTES,
  STATIC_PUBLIC_PAGES,
} from '@/e2e/support/publicPages'
import { A11Y_SCANS } from '@/e2e/support/a11yScans'

// e2e-p2 SC12: a new public page cannot be forgotten. Every page under app/(site) (outside the auth
// group) is either smoke-tested, covered as a detail page, or explicitly listed as not public.

const SITE_DIR = join(process.cwd(), 'app', '(site)')

const pageFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return pageFiles(path)
    return name === 'page.tsx' ? [path] : []
  })

/** app/(site)/walks/[slug]/page.tsx → /walks/[slug]; route groups like (auth) are dropped. */
const routeOf = (file: string): string => {
  const segments = relative(SITE_DIR, file).split(sep).slice(0, -1).filter((s) => !/^\(.+\)$/.test(s))
  return `/${segments.join('/')}`
}

const routes = pageFiles(SITE_DIR)
  .filter((file) => !relative(SITE_DIR, file).startsWith('(auth)'))
  .map(routeOf)

describe('public page coverage', () => {
  it('finds the site pages', () => {
    expect(routes).toContain('/')
    expect(routes).toContain('/walks/[slug]')
  })

  it.each(routes)('%s is smoke-tested, a covered detail page, or listed as not public', (route) => {
    const covered =
      STATIC_PUBLIC_PAGES.some((p) => p.path === route) ||
      DETAIL_PAGES.includes(route) ||
      NON_PUBLIC_ROUTES.some((r) => r.route === route)
    expect(covered, `${route} is not covered by an E2E list in e2e/support/publicPages.ts`).toBe(true)
  })

  it('lists only pages that exist', () => {
    const listed = [
      ...STATIC_PUBLIC_PAGES.map((p) => p.path),
      ...DETAIL_PAGES,
      ...NON_PUBLIC_ROUTES.map((r) => r.route),
    ]
    for (const route of listed) expect(routes, route).toContain(route)
  })

  it('gives every static page a heading and every non-public route a reason', () => {
    for (const page of STATIC_PUBLIC_PAGES) expect(page.heading.trim(), page.path).not.toBe('')
    for (const route of NON_PUBLIC_ROUTES) expect(route.reason.trim(), route.route).not.toBe('')
  })

  it('redirects legacy paths to pages that are smoke-tested', () => {
    for (const { from, to } of LEGACY_REDIRECTS) {
      expect(routes, from).not.toContain(from)
      expect(STATIC_PUBLIC_PAGES.map((p) => p.path), to).toContain(to)
    }
  })
})

describe('a11y scan coverage (e2e-p4-a11y SC12)', () => {
  it('every static public page has at least one scan in A11Y_SCANS', () => {
    for (const page of STATIC_PUBLIC_PAGES) {
      const covered = A11Y_SCANS.some(s => s.path === page.path)
      expect(covered, `no a11y scan for static page ${page.path}`).toBe(true)
    }
  })

  it('every detail page route has at least one scan in A11Y_SCANS', () => {
    for (const route of DETAIL_PAGES) {
      // Detail pages use real slugs (e.g. /walks/[slug] → /walks/e2e-…); match by path prefix
      const basePath = route.replace('/[slug]', '')
      const covered = A11Y_SCANS.some(s => s.path === route || s.path.startsWith(basePath + '/'))
      expect(covered, `no a11y scan for detail page ${route}`).toBe(true)
    }
  })
})
