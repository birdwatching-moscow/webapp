import { describe, it, expect } from 'vitest'
import { UnrecognizedActionError } from 'next/dist/client/components/unrecognized-action-error'
import { actionErrorMessage, STALE_PAGE_MESSAGE } from '@/utils/actionErrorMessage'

// After a deploy, a tab from the previous build calls a Server Action ID the server no longer has:
// Next.js throws UnrecognizedActionError (409 + x-nextjs-action-not-found). Retrying cannot help,
// so the admin must be told to reload instead of seeing a generic "try again".

describe('actionErrorMessage', () => {
  it('tells the admin to reload when the page is from an older deploy', () => {
    const error = new UnrecognizedActionError('Server Action "abc" was not found on the server.')
    expect(actionErrorMessage(error, 'Ошибка при создании')).toBe(STALE_PAGE_MESSAGE)
  })

  it('the stale-page message asks for a reload and warns that unsaved input is lost', () => {
    expect(STALE_PAGE_MESSAGE).toMatch(/обновите страницу/i)
    expect(STALE_PAGE_MESSAGE).toMatch(/не сохран/i)
  })

  it('returns the fallback for any other error', () => {
    expect(actionErrorMessage(new Error('boom'), 'Ошибка при создании')).toBe('Ошибка при создании')
  })

  it('returns the fallback for non-Error values', () => {
    expect(actionErrorMessage('boom', 'Ошибка при сохранении')).toBe('Ошибка при сохранении')
    expect(actionErrorMessage(undefined, 'Ошибка при сохранении')).toBe('Ошибка при сохранении')
  })
})
