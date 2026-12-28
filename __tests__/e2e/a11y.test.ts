// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { A11Y_TAGS, formatViolations, applyBaseline, expectNoA11yViolations } from '@/e2e/support/a11y'

// e2e-p4-a11y SC1: the a11y helper behaves as the spec describes.

const SRC = readFileSync(join(process.cwd(), 'e2e', 'support', 'a11y.ts'), 'utf8')

type MockViolation = Parameters<typeof applyBaseline>[0][number]

const makeViolation = (id: string, impact: string, ...targets: string[]): MockViolation => ({
  id,
  impact,
  nodes: targets.map(t => ({ target: [t], html: `<div class="${t.replace(/[^a-z-]/g, '')}">` })),
  helpUrl: `https://axe.deque.com/${id}`,
})

describe('A11Y_TAGS', () => {
  it('equals exactly wcag2a, wcag2aa, wcag21a, wcag21aa', () => {
    expect([...A11Y_TAGS]).toEqual(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
  })
})

describe('formatViolations', () => {
  it('returns empty string for no violations', () => {
    expect(formatViolations([])).toBe('')
  })

  it('formats each node as rule-id [impact] target (html) - helpUrl', () => {
    const result = formatViolations([makeViolation('label', 'critical', 'input#email')])
    expect(result).toContain('label [critical]')
    expect(result).toContain('input#email')
    expect(result).toContain('https://axe.deque.com/label')
  })

  it('sorts most severe impact first (critical before serious before moderate before minor)', () => {
    const violations = [
      makeViolation('a', 'moderate', 'div.a'),
      makeViolation('b', 'critical', 'div.b'),
      makeViolation('c', 'minor', 'div.c'),
      makeViolation('d', 'serious', 'div.d'),
    ]
    const lines = formatViolations(violations).split('\n')
    const impactOf = (line: string) => line.match(/\[(\w+)\]/)?.[1] ?? ''
    expect(impactOf(lines[0])).toBe('critical')
    expect(impactOf(lines[1])).toBe('serious')
    expect(impactOf(lines[2])).toBe('moderate')
    expect(impactOf(lines[3])).toBe('minor')
  })

  it('includes one line per node (a violation with 2 nodes produces 2 lines)', () => {
    const v = makeViolation('label', 'serious', 'input#a', 'input#b')
    const lines = formatViolations([v]).split('\n').filter(Boolean)
    expect(lines).toHaveLength(2)
  })
})

describe('applyBaseline', () => {
  const baseline = [
    { scan: 'home', rule: 'color-contrast', target: 'p.grey', reason: 'tracked', tracking: 'SC6' },
  ]

  it('removes a violation node that matches the baseline exactly', () => {
    const violations = [makeViolation('color-contrast', 'serious', 'p.grey')]
    const { remaining, stale } = applyBaseline(violations, 'home', baseline)
    expect(remaining).toHaveLength(0)
    expect(stale).toHaveLength(0)
  })

  it('reports a stale baseline entry that matched nothing', () => {
    const { remaining, stale } = applyBaseline([], 'home', baseline)
    expect(remaining).toHaveLength(0)
    expect(stale).toHaveLength(1)
    expect(stale[0]).toContain('STALE BASELINE')
    expect(stale[0]).toContain('p.grey')
    expect(stale[0]).toContain('remove it')
  })

  it('never removes a critical violation even when it is in the baseline', () => {
    const criticalBaseline = [{ scan: 'home', rule: 'label', target: 'input#x', reason: 'r', tracking: 't' }]
    const violations = [makeViolation('label', 'critical', 'input#x')]
    const { remaining } = applyBaseline(violations, 'home', criticalBaseline)
    expect(remaining).toHaveLength(1)
  })

  it('ignores baseline entries for a different scan key', () => {
    const violations = [makeViolation('color-contrast', 'serious', 'p.grey')]
    const { remaining } = applyBaseline(violations, 'other', baseline)
    expect(remaining).toHaveLength(1)
  })

  it('keeps a violation that has at least one non-baselined node', () => {
    const violations = [makeViolation('label', 'serious', 'input#baselined', 'input#new')]
    const mixed = [{ scan: 'home', rule: 'label', target: 'input#baselined', reason: 'r', tracking: 't' }]
    const { remaining } = applyBaseline(violations, 'home', mixed)
    expect(remaining).toHaveLength(1)
    expect(remaining[0].nodes).toHaveLength(1)
    expect(remaining[0].nodes[0].target[0]).toBe('input#new')
  })

  // Triage Q2: axe gives a node inside an iframe as ['iframe', '<inner selector>'].
  const framed = (...inner: string[]): MockViolation => ({
    id: 'color-contrast',
    impact: 'serious',
    nodes: inner.map(t => ({ target: ['iframe', t], html: '<span>' })),
    helpUrl: 'https://axe.deque.com/color-contrast',
  })

  it('matches a node inside an iframe by its full target joined with " >>> "', () => {
    const frameBaseline = [
      { scan: 'home', rule: 'color-contrast', target: 'iframe >>> span.date', reason: 'r', tracking: 't' },
    ]
    const { remaining, stale } = applyBaseline([framed('span.date', 'a.link')], 'home', frameBaseline)
    expect(stale).toHaveLength(0)
    expect(remaining).toHaveLength(1)
    expect(remaining[0].nodes.map(n => n.target)).toEqual([['iframe', 'a.link']])
  })

  it('does not match a node inside an iframe by the frame selector alone', () => {
    const frameOnly = [{ scan: 'home', rule: 'color-contrast', target: 'iframe', reason: 'r', tracking: 't' }]
    const { remaining, stale } = applyBaseline([framed('span.date')], 'home', frameOnly)
    expect(remaining).toHaveLength(1)
    expect(stale).toHaveLength(1)
  })
})

describe('formatViolations with iframes', () => {
  it('prints the full target of a node inside an iframe', () => {
    const v: MockViolation = {
      id: 'color-contrast',
      impact: 'serious',
      nodes: [{ target: ['iframe', 'span.date'], html: '<span>' }],
      helpUrl: 'https://axe.deque.com/color-contrast',
    }
    expect(formatViolations([v])).toContain(' iframe >>> span.date (')
  })
})

describe('expectNoA11yViolations', () => {
  it('is exported and is a function', () => {
    expect(expectNoA11yViolations).toBeTypeOf('function')
  })

  it('source does not call .disableRules() or .exclude()', () => {
    expect(SRC).not.toContain('.disableRules(')
    expect(SRC).not.toContain('.exclude(')
  })
})
