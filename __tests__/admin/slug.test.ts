import { describe, it, expect, vi } from 'vitest'
import { ensureUniqueSlug, MAX_SLUG_LENGTH } from '@/lib/admin/slug'

const free = () => vi.fn().mockResolvedValue(false)

const slugOf = (title: string) => ensureUniqueSlug(title, free())

describe('ensureUniqueSlug', () => {
  it('returns the base slug when no collision', async () => {
    const checkExists = free()
    const slug = await ensureUniqueSlug('hello world', checkExists)
    expect(slug).toBe('hello-world')
    expect(checkExists).toHaveBeenCalledWith('hello-world')
  })

  it('strips special characters and lowercases the slug', async () => {
    const slug = await slugOf('Hello, World!')
    expect(slug).toMatch(/^[a-z0-9-]+$/)
    expect(slug).not.toContain(',')
    expect(slug).not.toContain('!')
  })

  it('transliterates Cyrillic characters to Latin', async () => {
    expect(await slugOf('Прогулка по лесу')).toBe('progulka-lesu')
  })

  it('returns "event" fallback for an empty string input', async () => {
    expect(await slugOf('')).toBe('event')
  })

  it('returns "event" fallback when input contains only non-transliterable characters', async () => {
    expect(await slugOf('---')).toBe('event')
  })

  it('collapses consecutive spaces into a single hyphen', async () => {
    expect(await slugOf('hello  world')).toBe('hello-world')
  })

  it('returns an already-clean slug unchanged', async () => {
    expect(await slugOf('hello-world')).toBe('hello-world')
  })

  it('transliterates ё → yo', async () => {
    expect(await slugOf('ёж')).toBe('yozh')
  })

  it('transliterates щ → shch (multi-char Cyrillic mapping)', async () => {
    expect(await slugOf('Щука')).toBe('shchuka')
  })
})

describe('ensureUniqueSlug — collisions get a readable number', () => {
  it('appends -2 when the base slug is taken', async () => {
    const checkExists = vi.fn()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
    const slug = await ensureUniqueSlug('hello world', checkExists)
    expect(slug).toBe('hello-world-2')
    expect(checkExists).toHaveBeenLastCalledWith('hello-world-2')
  })

  it('counts up to the first free number', async () => {
    const checkExists = vi.fn()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
    const slug = await ensureUniqueSlug('walk', checkExists)
    expect(slug).toBe('walk-4')
    expect(checkExists).toHaveBeenCalledTimes(4)
  })

  it('handles a weekly walk copied many times (more than 5 collisions)', async () => {
    const taken = new Set(['walk', ...Array.from({ length: 50 }, (_, i) => `walk-${i + 2}`)])
    const slug = await ensureUniqueSlug('walk', async (s) => taken.has(s))
    expect(slug).toBe('walk-52')
  })

  it('never uses a random hex suffix', async () => {
    const checkExists = vi.fn()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
    const slug = await ensureUniqueSlug('walk', checkExists)
    expect(slug).not.toMatch(/-[0-9a-f]{4}$/)
  })

  it('throws when every numbered candidate is taken', async () => {
    await expect(ensureUniqueSlug('test', vi.fn().mockResolvedValue(true))).rejects.toThrow()
  })
})

describe('ensureUniqueSlug — no dates in the URL', () => {
  it('drops "day month year" from the title', async () => {
    expect(await slugOf('Весенний пролёт 12 мая 2027')).toBe('vesenniy-prolyot')
  })

  it('drops a month name in any case form', async () => {
    expect(await slugOf('Совы в январе')).toBe('sovy')
    expect(await slugOf('Птицы сентября')).toBe('ptitsy')
    expect(await slugOf('Майские дятлы, май')).toBe('mayskie-dyatly')
  })

  it('drops a standalone year, with or without "г." / "года"', async () => {
    expect(await slugOf('Кулики 2027')).toBe('kuliki')
    expect(await slugOf('Кулики 2027 г.')).toBe('kuliki')
    expect(await slugOf('Итоги 2026 года')).toBe('itogi')
  })

  it('drops numeric dates like 12.05, 12.05.2027 and 12/05', async () => {
    expect(await slugOf('Прогулка 12.05')).toBe('progulka')
    expect(await slugOf('Прогулка 12.05.2027')).toBe('progulka')
    expect(await slugOf('Прогулка 12/05')).toBe('progulka')
  })

  it('keeps numbers that are not dates', async () => {
    expect(await slugOf('Топ-10 птиц')).toBe('top-10-ptits')
    expect(await slugOf('Алтай: 7 дней')).toBe('altay-7-dney')
  })

  it('falls back to "event" when the title is only a date', async () => {
    expect(await slugOf('12 мая 2027')).toBe('event')
  })
})

describe('ensureUniqueSlug — short URL', () => {
  it('drops short Russian filler words', async () => {
    expect(await slugOf('Утро в парке и на пруду с птицами')).toBe('utro-parke-prudu-ptitsami')
  })

  it('keeps a filler word when it is the whole title', async () => {
    expect(await slugOf('И')).toBe('i')
  })

  it(`caps the slug at ${MAX_SLUG_LENGTH} characters on a word boundary`, async () => {
    const slug = await slugOf(
      'Утренний бёрдвотчинг в Покровском-Стрешнево: первые перелётные птицы весны и голоса леса',
    )
    expect(slug.length).toBeLessThanOrEqual(MAX_SLUG_LENGTH)
    expect(slug).toBe('utrenniy-byordvotching-pokrovskom-streshnevo-pervye')
    expect(slug.endsWith('-')).toBe(false)
  })

  it('hard-cuts a single word longer than the cap', async () => {
    const slug = await slugOf('a'.repeat(MAX_SLUG_LENGTH + 20))
    expect(slug).toBe('a'.repeat(MAX_SLUG_LENGTH))
  })

  it('MAX_SLUG_LENGTH is 60', () => {
    expect(MAX_SLUG_LENGTH).toBe(60)
  })
})

describe('ensureUniqueSlug — й is transliterated as y', () => {
  it('turns -ий / -ый / -ой endings into -iy / -yy / -oy', async () => {
    expect(await slugOf('Каспийский берег')).toBe('kaspiyskiy-bereg')
    expect(await slugOf('Лосиный остров')).toBe('losinyy-ostrov')
    expect(await slugOf('Горный Алтай')).toBe('gornyy-altay')
  })

  it('never emits j for Cyrillic input', async () => {
    expect(await slugOf('Йошкар-Ола, май')).not.toContain('j')
  })
})
