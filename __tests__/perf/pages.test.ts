import { describe, it, expect } from 'vitest'
import { discoverSlugs } from '@/perf/k6/lib/pages.js'

// performance-testing SC9: browse.js finds detail pages from the listing HTML.

const LISTING = `
  <nav><a href="/walks">Прогулки</a><a href="/expeditions">Экспедиции</a></nav>
  <a href="/walks/utki-na-prudu">Утки</a>
  <a class="card" href="/walks/zimnie-pticy?from=home">Зима</a>
  <a href="/walks/utki-na-prudu">Утки ещё раз</a>
  <a href="/expeditions/baikal">Байкал</a>
  <a href="https://other.ru/walks/foreign">чужая</a>
  <a href='/walks/single-quoted'>одинарные</a>
`

describe('discoverSlugs', () => {
  it('returns unique walk slugs, without the listing link or query strings', () => {
    expect(discoverSlugs(LISTING, 'walks')).toEqual(['utki-na-prudu', 'zimnie-pticy', 'single-quoted'])
  })

  it('returns expedition slugs for the expeditions section', () => {
    expect(discoverSlugs(LISTING, 'expeditions')).toEqual(['baikal'])
  })

  it('ignores links to other sites', () => {
    expect(discoverSlugs(LISTING, 'walks')).not.toContain('foreign')
  })

  it('returns an empty list for a listing without items', () => {
    expect(discoverSlugs('<main><h1>Прогулки</h1><p>Скоро</p></main>', 'walks')).toEqual([])
    expect(discoverSlugs('', 'expeditions')).toEqual([])
  })
})
