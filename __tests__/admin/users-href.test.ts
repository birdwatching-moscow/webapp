import { describe, it, expect } from 'vitest'
import { usersHref } from '@/app/admin/users/_tabs'
import { ROUTES } from '@/utils/routes'

const query = (href: string) => new URLSearchParams(href.split('?')[1] ?? '')

describe('usersHref with a page (C4)', () => {
  it.each([[undefined], [1]])('omits page=%j', (page) => {
    expect(usersHref('all', '', page)).toBe(ROUTES.admin.users)
    expect(query(usersHref('USER', 'анна', page)).has('page')).toBe(false)
  })

  it('keeps tab and q and adds the page', () => {
    const href = usersHref('USER', 'анна', 2)
    expect(href.startsWith(`${ROUTES.admin.users}?`)).toBe(true)
    const qs = query(href)
    expect(qs.get('tab')).toBe('USER')
    expect(qs.get('q')).toBe('анна')
    expect(qs.get('page')).toBe('2')
  })

  it('drops q on a tab without search but keeps the page', () => {
    const qs = query(usersHref('ADMIN', 'x', 3))
    expect(qs.get('tab')).toBe('ADMIN')
    expect(qs.has('q')).toBe(false)
    expect(qs.get('page')).toBe('3')
  })
})
