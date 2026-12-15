import { describe, it, expect } from 'vitest'
import { z } from 'zod'
import {
  BUYER_ORDER,
  E2E_ADMIN,
  E2E_BIRDID,
  E2E_ADMIN_RESET,
  E2E_SUPERADMIN,
  E2E_EXPEDITION,
  E2E_LOGIN_CODE,
  E2E_TEST_EMAIL_DOMAIN,
  E2E_USERS,
  E2E_WALKS,
  FOREIGN_ORDER,
  MISSING_ID,
} from '@/e2e/fixtures/seedData'
import { LOGIN_CODE_ALPHABET, LOGIN_CODE_LENGTH, PASSWORD_MIN_LENGTH } from '@/lib/constants'
import { latinOnlyError } from '@/utils/validateAuthFields'

// e2e-p1 SC25: the fixed test data stays valid as the app's rules change.

describe('E2E seed data', () => {
  it('uses only @example.test emails, all distinct', () => {
    const emails = E2E_USERS.map(u => u.email)
    for (const email of emails) expect(email.endsWith(E2E_TEST_EMAIL_DOMAIN), email).toBe(true)
    expect(new Set(emails).size).toBe(emails.length)
  })

  it('gives every fixed id a distinct valid v4 uuid', () => {
    const ids = [
      ...E2E_USERS.map(u => u.id),
      ...E2E_WALKS.map(w => w.id),
      BUYER_ORDER.id, BUYER_ORDER.ticketId,
      FOREIGN_ORDER.id, FOREIGN_ORDER.ticketId,
      E2E_EXPEDITION.id,
      MISSING_ID,
    ]
    for (const id of ids) expect(z.uuidv4().safeParse(id).success, id).toBe(true)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('gives the admins a password the app would accept', () => {
    for (const admin of [E2E_ADMIN, E2E_ADMIN_RESET, E2E_SUPERADMIN]) {
      expect(admin.password.length).toBeGreaterThanOrEqual(PASSWORD_MIN_LENGTH)
      expect(latinOnlyError(admin.password)).toBe('')
    }
  })

  it('plants a code of the shape the app generates', () => {
    expect(E2E_LOGIN_CODE).toHaveLength(LOGIN_CODE_LENGTH)
    for (const char of E2E_LOGIN_CODE) expect(LOGIN_CODE_ALPHABET).toContain(char)
  })

  // e2e-p2 SC13: the app reads the BirdID page from its fixed singleton id (lib/birdid.ts)
  it('seeds BirdID under the singleton id the app reads', () => {
    expect(E2E_BIRDID.id).toBe('singleton')
    expect(E2E_BIRDID.title.trim()).not.toBe('')
  })
})
