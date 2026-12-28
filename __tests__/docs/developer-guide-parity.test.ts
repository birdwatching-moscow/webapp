// @vitest-environment node
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'

// robokassa-payment SC48: the English and Russian developer guides describe the same thing — same
// structure, same env variables — and both describe Robokassa.

const ROOT = process.cwd()
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n')
const EN = read('docs/developer-guide.en.md')
const RU = read('docs/developer-guide.ru.md')

/** Heading levels in order, outside fenced code blocks (where `#` is a shell comment). */
const headingLevels = (markdown: string): number[] => {
  let inFence = false
  const levels: number[] = []
  for (const line of markdown.split('\n')) {
    if (line.trimStart().startsWith('```')) inFence = !inFence
    else if (!inFence && /^#{1,6} /.test(line)) levels.push(line.indexOf(' '))
  }
  return levels
}

/** Env variable names written as code: `ROBOKASSA_MODE`, `ROBOKASSA_MODE=stub`. */
const envVars = (markdown: string): string[] =>
  [...new Set([...markdown.matchAll(/`([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)(?:=[^`]*)?`/g)].map(m => m[1]))].sort()

describe('developer guides — en and ru match (SC48)', () => {
  it('have the same headings, level by level', () => {
    expect(headingLevels(RU)).toEqual(headingLevels(EN))
  })

  it('name the same env variables', () => {
    expect(envVars(RU)).toEqual(envVars(EN))
  })
})

describe.each([['en', EN], ['ru', RU]])('developer guide (%s) — Robokassa (SC48)', (_lang, guide) => {
  it.each([
    'ROBOKASSA_MODE',
    'ROBOKASSA_VERIFY_IP',
    '/api/payments/robokassa/result',
    '/dev/robokassa/',
    '/checkout/return',
  ])('mentions %s', (needle) => {
    expect(guide).toContain(needle)
  })
})

describe('no new payment dependency (SC48)', () => {
  it('package.json has no Robokassa SDK: signing uses node:crypto', () => {
    expect(read('package.json')).not.toMatch(/robokassa/i)
  })
})
