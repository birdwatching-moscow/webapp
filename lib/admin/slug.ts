/** Longest base slug, before a "-2"-style collision number. */
export const MAX_SLUG_LENGTH = 60

/** Highest collision number tried: a weekly walk copied for years stays well below it. */
const MAX_SLUG_NUMBER = 1000

/** First collision number: the original keeps the bare slug, the first copy gets "-2". */
const FIRST_SLUG_NUMBER = 2

const FALLBACK_SLUG = 'event'

const CYRILLIC: Record<string, string> = {
  'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd',
  'е': 'e', 'ё': 'yo', 'ж': 'zh', 'з': 'z', 'и': 'i',
  'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm', 'н': 'n',
  'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't',
  'у': 'u', 'ф': 'f', 'х': 'kh', 'ц': 'ts', 'ч': 'ch',
  'ш': 'sh', 'щ': 'shch', 'ъ': '', 'ы': 'y', 'ь': '',
  'э': 'e', 'ю': 'yu', 'я': 'ya',
}

/** Short prepositions and conjunctions that only lengthen a URL. */
const STOP_WORDS = new Set([
  'а', 'в', 'во', 'и', 'к', 'ко', 'на', 'о', 'об', 'по', 'с', 'со', 'у', 'за', 'из', 'от', 'до',
])

/** Month stems: matches every case form — «января», «сентябре», «марта»… */
const MONTH_STEMS = [
  'январ', 'феврал', 'март', 'апрел', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр',
]
/** «май» is matched whole: its stem «ма» would also catch «майские», «маршрут»… */
const MAY_FORMS = new Set(['май', 'мая', 'мае'])

const isMonth = (word: string): boolean =>
  MAY_FORMS.has(word) || MONTH_STEMS.some((stem) => word.startsWith(stem))

const YEAR = /^(?:19|20)\d{2}$/
const YEAR_WORD = /^(?:г|год|года|году)$/
const DAY = /^(?:0?[1-9]|[12]\d|3[01])$/
/** 12.05.2027, 12/05/27 and 12.05 — removed before splitting into words, full dates first. */
const FULL_NUMERIC_DATE = /\b\d{1,2}[./]\d{1,2}[./]\d{2,4}\b/g
const SHORT_NUMERIC_DATE = /\b\d{1,2}[./]\d{1,2}\b/g

const transliterate = (word: string): string =>
  word.split('').map((ch) => CYRILLIC[ch] ?? ch).join('')

const isDateWord = (words: string[], i: number): boolean => {
  const word = words[i]
  if (isMonth(word) || YEAR.test(word)) return true
  if (DAY.test(word) && isMonth(words[i + 1] ?? '')) return true
  return YEAR_WORD.test(word) && YEAR.test(words[i - 1] ?? '')
}

const capLength = (words: string[]): string => {
  let slug = ''
  for (const word of words) {
    const next = slug ? `${slug}-${word}` : word
    if (next.length > MAX_SLUG_LENGTH) break
    slug = next
  }
  return slug || words[0].slice(0, MAX_SLUG_LENGTH)
}

const slugify = (title: string): string => {
  const words = title
    .toLowerCase()
    .replace(FULL_NUMERIC_DATE, ' ')
    .replace(SHORT_NUMERIC_DATE, ' ')
    .split(/[^a-z0-9а-яё]+/)
    .filter(Boolean)

  const dateless = words.filter((_, i) => !isDateWord(words, i))
  const meaningful = dateless.filter((word) => !STOP_WORDS.has(word))
  const latin = (meaningful.length > 0 ? meaningful : dateless)
    .map(transliterate)
    .filter(Boolean)

  return latin.length > 0 ? capLength(latin) : FALLBACK_SLUG
}

export const ensureUniqueSlug = async (
  title: string,
  checkExists: (slug: string) => Promise<boolean>,
): Promise<string> => {
  const base = slugify(title)

  if (!(await checkExists(base))) return base

  for (let n = FIRST_SLUG_NUMBER; n <= MAX_SLUG_NUMBER; n++) {
    const candidate = `${base}-${n}`
    if (!(await checkExists(candidate))) return candidate
  }

  throw new Error('Не удалось сгенерировать уникальный slug. Попробуйте ещё раз.')
}
