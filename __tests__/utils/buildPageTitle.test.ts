import { describe, it, expect } from 'vitest'
import { buildPageTitle, MAX_TITLE_LENGTH } from '@/utils/buildPageTitle'

const length = (s: string) => [...s].length

describe('buildPageTitle', () => {
  it('appends the brand when the result fits in 60 characters', () => {
    expect(buildPageTitle('Прогулки за птицами в Москве')).toBe('Прогулки за птицами в Москве | Birdwatching Moscow')
  })

  it('keeps the brand when the result is exactly 60 characters', () => {
    const title = buildPageTitle('Экспедиции за птицами по России и миру')
    expect(title).toBe('Экспедиции за птицами по России и миру | Birdwatching Moscow')
    expect(length(title)).toBe(MAX_TITLE_LENGTH)
  })

  it('drops the brand when main text plus brand would exceed 60 characters', () => {
    const main = 'Бёрдвотчинг в Москве: прогулки и экспедиции за птицами'
    expect(buildPageTitle(main)).toBe(main)
  })

  it('truncates long text at a word boundary and adds an ellipsis', () => {
    const main = 'Весенняя прогулка по Кузьминкам и Люблинскому парку с поиском дятлов, сов и первых перелётных птиц'
    const title = buildPageTitle(main)
    expect(length(title)).toBeLessThanOrEqual(MAX_TITLE_LENGTH)
    expect(title.endsWith('…')).toBe(true)
    expect(main.startsWith(title.slice(0, -1))).toBe(true)
    expect(main[[...title].length - 1]).toBe(' ')
  })

  it('does not leave punctuation before the ellipsis', () => {
    const main = 'Прогулка по Кузьминкам, Люблинскому парку, Царицыну, Коломенскому, Сокольникам'
    const title = buildPageTitle(main)
    expect(title).not.toMatch(/[,.:;—–-]\s*…$/)
    expect(title.endsWith('…')).toBe(true)
  })

  it('hard-cuts a single word longer than the limit', () => {
    const main = 'а'.repeat(100)
    const title = buildPageTitle(main)
    expect(title).toBe(`${'а'.repeat(MAX_TITLE_LENGTH - 1)}…`)
  })

  it('trims surrounding whitespace before measuring', () => {
    expect(buildPageTitle('  Партнёры проекта  ')).toBe('Партнёры проекта | Birdwatching Moscow')
  })

  it('returns just the brand for empty text', () => {
    expect(buildPageTitle('   ')).toBe('Birdwatching Moscow')
  })
})
