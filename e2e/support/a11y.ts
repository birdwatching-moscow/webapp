// A11y helpers for the axe/Playwright E2E suite (e2e-p4-a11y).
//
// Pure functions (A11Y_TAGS, formatViolations, applyBaseline) have no runtime dependency on
// Playwright or axe-core, so Vitest can import and test them without a browser.
// expectNoA11yViolations uses dynamic imports for @axe-core/playwright to stay Vitest-compatible.

import type { Page } from '@playwright/test'
import type { BaselineEntry } from './a11yBaseline'

/** WCAG rule sets for every axe scan. No best-practice — that set is intentionally excluded. */
export const A11Y_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] as const

// ── Minimal type for axe Result nodes ────────────────────────────────────────

interface ViolationNode {
  target: string[]
  html: string
}

export interface Violation {
  id: string
  impact: string
  nodes: ViolationNode[]
  helpUrl: string
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** axe's notation for a node inside a frame: the frame selector, then the selector within it. */
const nodeTarget = (node: ViolationNode): string => node.target.join(' >>> ')

const IMPACT_ORDER: Record<string, number> = {
  critical: 0,
  serious: 1,
  moderate: 2,
  minor: 3,
}

/** Formats violations for a human-readable failure message. One line per node, sorted by impact. */
export function formatViolations(violations: Violation[]): string {
  if (violations.length === 0) return ''

  const lines: string[] = []
  for (const v of violations) {
    for (const node of v.nodes) {
      const target = nodeTarget(node) || '(unknown)'
      const html = node.html.length > 80 ? node.html.slice(0, 80) : node.html
      lines.push(`${v.id} [${v.impact}] ${target} (${html}) - ${v.helpUrl}`)
    }
  }

  lines.sort((a, b) => {
    const ia = a.match(/\[(\w+)\]/)?.[1] ?? ''
    const ib = b.match(/\[(\w+)\]/)?.[1] ?? ''
    return (IMPACT_ORDER[ia] ?? 99) - (IMPACT_ORDER[ib] ?? 99)
  })

  return lines.join('\n')
}

/**
 * Filters known violations using the baseline.
 * Critical violations are NEVER removed even if baselined.
 * Returns the remaining violations (with baselined nodes removed) and stale baseline messages.
 */
export function applyBaseline(
  violations: Violation[],
  scanKey: string,
  baseline: BaselineEntry[],
): { remaining: Violation[]; stale: string[] } {
  const scanEntries = baseline.filter(e => e.scan === scanKey)
  const consumed = new Set<number>()

  const remaining = violations
    .map(v => {
      if (v.impact === 'critical') return v
      const filteredNodes = v.nodes.filter(node => {
        const target = nodeTarget(node)
        const idx = scanEntries.findIndex(
          (e, i) => !consumed.has(i) && e.rule === v.id && e.target === target,
        )
        if (idx !== -1) {
          consumed.add(idx)
          return false
        }
        return true
      })
      return filteredNodes.length === 0 ? null : { ...v, nodes: filteredNodes }
    })
    .filter((v): v is Violation => v !== null)

  const stale = scanEntries
    .filter((_, i) => !consumed.has(i))
    .map(e => `STALE BASELINE: ${e.rule} ${e.target} - remove it`)

  return { remaining, stale }
}

/**
 * Runs axe on the page and asserts no unfixed violations.
 * Uses dynamic imports so this file is importable by Vitest without a Playwright environment.
 */
export async function expectNoA11yViolations(
  page: Page,
  scanKey: string,
  baseline: BaselineEntry[],
): Promise<void> {
  const { AxeBuilder } = await import('@axe-core/playwright')
  const { expect } = await import('@playwright/test')

  // Settle the page first, or axe scans a moment that no user sees:
  // 1. Streamed admin lists show an aria-busy skeleton after the h1 is already there; scanning it
  //    misses the real rows (the admin:users USER-badge baseline entry then reads as stale).
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0)
  // 2. CSS transitions still running (e.g. a button that appeared under the cursor fading into its
  //    hover colours) give mid-way colours with a bogus contrast ratio. reducedMotion emulation does
  //    not stop them: the app has no prefers-reduced-motion rule. Endless animations are not waited on.
  await page.evaluate(() =>
    Promise.all(
      document.getAnimations()
        .filter(a => a instanceof CSSTransition)
        .map(a => a.finished.catch(() => undefined)),
    ),
  )

  const results = await new AxeBuilder({ page })
    .withTags([...A11Y_TAGS])
    .analyze()

  const { remaining, stale } = applyBaseline(
    results.violations as Violation[],
    scanKey,
    baseline,
  )

  if (stale.length > 0) {
    expect(stale, `Stale baseline entries — remove them:\n${stale.join('\n')}`).toHaveLength(0)
  }

  if (remaining.length > 0) {
    expect(remaining, `Accessibility violations on scan "${scanKey}":\n${formatViolations(remaining)}`).toHaveLength(0)
  }
}
