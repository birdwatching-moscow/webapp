import { describe, it, expect, vi } from 'vitest'
import path from 'path'
import { readdirSync } from 'fs'
import { nameFromFilename, getRandomBirdSrc } from '@/lib/footer-birds'

vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs')>()
  return { ...actual, readdirSync: vi.fn() }
})

describe('getRandomBirdSrc', () => {
  it('reads images from public/hero-footer-birds and serves them from /hero-footer-birds', () => {
    vi.mocked(readdirSync).mockReturnValue(['kingfisher.png'] as never)
    expect(getRandomBirdSrc()?.src).toBe('/hero-footer-birds/kingfisher.png')
    expect(readdirSync).toHaveBeenCalledWith(path.join(process.cwd(), 'public', 'hero-footer-birds'))
  })

  it('returns null when the folder is missing', () => {
    vi.mocked(readdirSync).mockImplementation(() => { throw new Error('ENOENT') })
    expect(getRandomBirdSrc()).toBeNull()
  })
})

describe('nameFromFilename', () => {
  it('removes extension', () => {
    expect(nameFromFilename('kingfisher.jpg')).toBe('Kingfisher')
  })

  it('replaces hyphens with spaces', () => {
    expect(nameFromFilename('great-tit.jpg')).toBe('Great tit')
  })

  it('replaces underscores with spaces', () => {
    expect(nameFromFilename('great_spotted_woodpecker.png')).toBe('Great spotted woodpecker')
  })

  it('capitalises the first letter', () => {
    expect(nameFromFilename('robin.webp')).toBe('Robin')
  })

  it('handles Cyrillic filenames', () => {
    expect(nameFromFilename('зимородок.jpg')).toBe('Зимородок')
  })

  it('handles multiple consecutive hyphens', () => {
    expect(nameFromFilename('blue--tit.jpg')).toBe('Blue tit')
  })

  it('handles all supported extensions', () => {
    expect(nameFromFilename('swift.jpeg')).toBe('Swift')
    expect(nameFromFilename('swift.png')).toBe('Swift')
    expect(nameFromFilename('swift.webp')).toBe('Swift')
    expect(nameFromFilename('swift.avif')).toBe('Swift')
  })
})
