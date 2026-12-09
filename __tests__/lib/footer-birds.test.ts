import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import path from 'path'
import { readdirSync } from 'fs'
import { readPngSize } from '@/lib/imageSize'
import { nameFromFilename, getHeroBird, getFooterBird } from '@/lib/footer-birds'

vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs')>()
  return { ...actual, readdirSync: vi.fn() }
})

vi.mock('@/lib/imageSize', () => ({ readPngSize: vi.fn() }))

const BIRDS_DIR = path.join(process.cwd(), 'public', 'hero-footer-birds')

/** Pixel size every mocked file reports unless a test overrides it. */
const SIZE = { width: 1000, height: 500 }

const FOLDER_FILES = [
  'great-tit.png',
  'hero-crossbill.png',
  'hero-robin.png',
  'hero-swift.png',
  'kingfisher.png',
  'mobile-great-tit.png',
  'mobile-hero-crossbill.png',
  'mobile-kingfisher.png',
  'notes.txt',
]

const mockFolder = (files: string[]) => {
  vi.mocked(readdirSync).mockReturnValue(files as never)
}

/** Every value a picker can return for `key`, by sweeping Math.random across [0, 1). */
const allPicks = <T>(pick: () => T | null, key: (v: T) => string, steps = 60) => {
  const picks = new Set<string>()
  for (let i = 0; i < steps; i++) {
    vi.spyOn(Math, 'random').mockReturnValue(i / steps)
    const v = pick()
    if (v) picks.add(key(v))
  }
  return picks
}

const src = (file: string) => `/hero-footer-birds/${file}`

beforeEach(() => {
  vi.mocked(readPngSize).mockReturnValue(SIZE)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('getHeroBird — desktop', () => {
  it('reads images from public/hero-footer-birds', () => {
    mockFolder(['hero-robin.png'])
    getHeroBird()
    expect(readdirSync).toHaveBeenCalledWith(BIRDS_DIR)
  })

  it('picks from hero- and unprefixed birds, never mobile-', () => {
    mockFolder(FOLDER_FILES)
    expect(allPicks(getHeroBird, b => b.desktop.src)).toEqual(new Set([
      src('great-tit.png'), src('hero-crossbill.png'), src('hero-robin.png'),
      src('hero-swift.png'), src('kingfisher.png'),
    ]))
  })

  it('reports the pixel size of the desktop and mobile files', () => {
    mockFolder(['hero-crossbill.png', 'mobile-hero-crossbill.png'])
    vi.mocked(readPngSize).mockImplementation(file =>
      String(file).endsWith('mobile-hero-crossbill.png') ? { width: 984, height: 718 } : { width: 1168, height: 914 })
    expect(getHeroBird()).toMatchObject({
      desktop: { src: src('hero-crossbill.png'), name: 'Crossbill', width: 1168, height: 914 },
      mobile:  { src: src('mobile-hero-crossbill.png'), name: 'Crossbill', width: 984, height: 718 },
    })
  })

  it('skips files whose size cannot be read', () => {
    mockFolder(['hero-robin.png', 'hero-broken.png'])
    vi.mocked(readPngSize).mockImplementation(file => String(file).endsWith('hero-broken.png') ? null : SIZE)
    expect(allPicks(getHeroBird, b => b.desktop.src)).toEqual(new Set([src('hero-robin.png')]))
  })

  it('returns null when only mobile- images exist', () => {
    mockFolder(['mobile-kingfisher.png'])
    expect(getHeroBird()).toBeNull()
  })

  it('returns null when the folder is missing', () => {
    vi.mocked(readdirSync).mockImplementation(() => { throw new Error('ENOENT') })
    expect(getHeroBird()).toBeNull()
  })
})

describe('getHeroBird — mobile', () => {
  it('uses the bird’s own mobile- file for a hero- bird', () => {
    mockFolder(['hero-crossbill.png', 'mobile-hero-crossbill.png', 'mobile-kingfisher.png'])
    expect(getHeroBird()?.mobile.src).toBe(src('mobile-hero-crossbill.png'))
  })

  it('uses the bird’s own mobile- file for an unprefixed bird', () => {
    mockFolder(['kingfisher.png', 'mobile-great-tit.png', 'mobile-kingfisher.png'])
    expect(getHeroBird()?.mobile.src).toBe(src('mobile-kingfisher.png'))
  })

  it('falls back to the same bird’s desktop image, never another bird', () => {
    mockFolder(['hero-robin.png', 'mobile-great-tit.png', 'mobile-kingfisher.png'])
    const bird = getHeroBird()
    expect(bird?.mobile).toEqual(bird?.desktop)
  })
})

describe('getHeroBird — right inset', () => {
  it('insets the swift from the right edge, as in the mockup', () => {
    mockFolder(['hero-swift.png'])
    expect(getHeroBird()?.insetRight).toBe(true)
  })

  it.each(['hero-robin.png', 'kingfisher.png'])('keeps %s flush with the right edge', (file) => {
    mockFolder([file])
    expect(getHeroBird()?.insetRight).toBe(false)
  })
})

describe('getFooterBird', () => {
  it('picks from every mobile- image and nothing else', () => {
    mockFolder(FOLDER_FILES)
    expect(allPicks(getFooterBird, b => b.src)).toEqual(new Set([
      src('mobile-great-tit.png'), src('mobile-hero-crossbill.png'), src('mobile-kingfisher.png'),
    ]))
  })

  it('returns the photo with its name and pixel size', () => {
    mockFolder(['mobile-kingfisher.png'])
    vi.mocked(readPngSize).mockReturnValue({ width: 1052, height: 571 })
    expect(getFooterBird()).toEqual({ src: src('mobile-kingfisher.png'), name: 'Kingfisher', width: 1052, height: 571 })
  })

  it('returns null when there are no mobile- images', () => {
    mockFolder(['hero-robin.png', 'kingfisher.png'])
    expect(getFooterBird()).toBeNull()
  })

  it('returns null when the folder is missing', () => {
    vi.mocked(readdirSync).mockImplementation(() => { throw new Error('ENOENT') })
    expect(getFooterBird()).toBeNull()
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

  it('strips the hero- prefix', () => {
    expect(nameFromFilename('hero-blue-cheeked-bee-eater.png')).toBe('Blue cheeked bee eater')
  })

  it('strips the mobile- prefix', () => {
    expect(nameFromFilename('mobile-great-tit.png')).toBe('Great tit')
  })

  it('strips a combined mobile-hero- prefix', () => {
    expect(nameFromFilename('mobile-hero-crossbill.png')).toBe('Crossbill')
  })
})
