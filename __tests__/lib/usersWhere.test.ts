import { describe, it, expect } from 'vitest'
import { buildUsersWhere, parseUsersTab, isSearchable } from '@/lib/admin/usersWhere'

describe('parseUsersTab', () => {
  it.each(['all', 'USER', 'ADMIN', 'SUPERADMIN', 'blocked'] as const)('accepts %s', (tab) => {
    expect(parseUsersTab(tab)).toBe(tab)
  })

  it.each([undefined, null, '', 'deleted', 'admin'])('unknown value %s → all', (raw) => {
    expect(parseUsersTab(raw)).toBe('all')
  })
})

describe('isSearchable', () => {
  it('ADMIN and SUPERADMIN tabs have no search', () => {
    expect(isSearchable('ADMIN')).toBe(false)
    expect(isSearchable('SUPERADMIN')).toBe(false)
  })

  it.each(['all', 'USER', 'blocked'] as const)('%s tab is searchable', (tab) => {
    expect(isSearchable(tab)).toBe(true)
  })
})

describe('buildUsersWhere', () => {
  it('all → only excludes deleted users', () => {
    expect(buildUsersWhere('all', '')).toEqual({ deletedAt: null })
  })

  it('role tab filters by role', () => {
    expect(buildUsersWhere('USER', '')).toEqual({ deletedAt: null, role: 'USER' })
  })

  it('blocked tab filters by blockedAt', () => {
    expect(buildUsersWhere('blocked', '')).toEqual({ deletedAt: null, blockedAt: { not: null } })
  })

  it('search matches email or name, case-insensitively', () => {
    expect(buildUsersWhere('blocked', 'anna')).toEqual({
      deletedAt: null,
      blockedAt: { not: null },
      OR: [
        { email: { contains: 'anna', mode: 'insensitive' } },
        { name:  { contains: 'anna', mode: 'insensitive' } },
      ],
    })
  })

  it('search is ignored on tabs without search', () => {
    expect(buildUsersWhere('ADMIN', 'anna')).toEqual({ deletedAt: null, role: 'ADMIN' })
  })

  it('surrounding whitespace in the search is trimmed; blank search is no filter', () => {
    expect(buildUsersWhere('all', '   ')).toEqual({ deletedAt: null })
    expect(buildUsersWhere('all', ' anna ')).toMatchObject({ OR: expect.any(Array) })
    expect(JSON.stringify(buildUsersWhere('all', ' anna '))).toContain('"contains":"anna"')
  })
})
