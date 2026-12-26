/** Search engines cut a <title> longer than this in results. */
export const MAX_TITLE_LENGTH = 60

const BRAND = 'Birdwatching Moscow'
const SEPARATOR = ' | '
const ELLIPSIS = '…'
const TRAILING_PUNCTUATION = /[\s,.:;—–-]+$/

const charLength = (s: string) => [...s].length

const truncate = (text: string): string => {
  const chars = [...text]
  const room = MAX_TITLE_LENGTH - ELLIPSIS.length
  const cut = chars.slice(0, room).join('')
  // Cut at the last whole word, unless the next char already starts a new word.
  const atBoundary = chars[room] === ' '
  const lastSpace = cut.lastIndexOf(' ')
  const words = atBoundary || lastSpace <= 0 ? cut : cut.slice(0, lastSpace)
  return `${words.replace(TRAILING_PUNCTUATION, '')}${ELLIPSIS}`
}

/**
 * Builds a page <title> of at most MAX_TITLE_LENGTH characters with the key text first:
 * appends the brand when it fits, otherwise drops it, and cuts overlong text at a word.
 */
export const buildPageTitle = (main: string): string => {
  const text = main.trim()
  if (!text) return BRAND

  const branded = `${text}${SEPARATOR}${BRAND}`
  if (charLength(branded) <= MAX_TITLE_LENGTH) return branded
  if (charLength(text) <= MAX_TITLE_LENGTH) return text
  return truncate(text)
}
