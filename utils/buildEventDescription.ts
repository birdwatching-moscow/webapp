import { MAX_DESCRIPTION_LENGTH } from '@/lib/seo/pageDescriptions'

const ELLIPSIS = '…'
const TRAILING_PUNCTUATION = /[\s,.:;—–-]+$/

const charLength = (s: string) => [...s].length

/** Cuts text to at most `max` characters at the last whole word, ending in an ellipsis. */
const truncateAtWord = (text: string, max: number): string => {
  const chars = [...text]
  const room = max - ELLIPSIS.length
  const cut = chars.slice(0, room).join('')
  const atBoundary = chars[room] === ' '
  const lastSpace = cut.lastIndexOf(' ')
  const words = atBoundary || lastSpace <= 0 ? cut : cut.slice(0, lastSpace)
  return `${words.replace(TRAILING_PUNCTUATION, '')}${ELLIPSIS}`
}

/**
 * Builds «{title}, {date} — {tail}» within MAX_DESCRIPTION_LENGTH characters.
 * Only the title is shortened, so the date and the fixed text always stay whole.
 */
export const buildEventDescription = (title: string, date: string, tail: string): string => {
  const suffix = `, ${date} — ${tail}`
  const name = title.trim()
  const room = MAX_DESCRIPTION_LENGTH - charLength(suffix)
  const fitted = charLength(name) <= room ? name : truncateAtWord(name, room)
  return `${fitted}${suffix}`
}
