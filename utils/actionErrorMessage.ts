export const STALE_PAGE_MESSAGE =
  'Сайт обновился, и эта страница устарела. Обновите страницу и повторите — всё, что не сохранено, пропадёт.'

/**
 * The name Next.js gives the error it throws when a tab from a previous deploy calls a Server Action
 * the server no longer has (409 + x-nextjs-action-not-found). Checked by name rather than with
 * next/navigation's unstable_isUnrecognizedActionError: that export is unstable, and the forms' tests
 * mock next/navigation.
 */
const UNRECOGNIZED_ACTION_ERROR_NAME = 'UnrecognizedActionError'

const isStalePageError = (error: unknown): boolean =>
  error instanceof Error && error.name === UNRECOGNIZED_ACTION_ERROR_NAME

/** The message to show for an error thrown by a Server Action call. */
export const actionErrorMessage = (error: unknown, fallback: string): string =>
  isStalePageError(error) ? STALE_PAGE_MESSAGE : fallback
