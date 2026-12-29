import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import path from 'path'
import { readdirSync } from 'fs'
import { readPngSize } from '@/lib/imageSize'
import { nameFromFilename, getPageBird } from '@/lib/footer-birds'

vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs')>()
  return { ...actual, readdirSync: vi.fn() }
})

vi.mock('@/lib/imageSize', () => ({ readPngSize: vi.fn() }))

// Outside a server render React's `cache` does not memoize; make it behave as it
// does within one server request, so a request-memoized picker would be caught.
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  const serverCache = <A extends unknown[], R>(fn: (...args: A) => R) => {
    let hit = false
    let value: R
    return (...args: A): R => {
      if (!hit) { value = fn(...args); hit = true }
      return value
    }
  }
  return { ...actual, cache: serverCache }
})

const BIRDS_DIR = path.join(process.cwd(), 'public', 'hero-footer-birds')

/** Pixel size every mocked file reports unless a test overrides it. */
const SIZE = { width: 1800, height: 1440 }

const FOLDER_FILES = [
  'bluethroat.png',
  'crossbill.png',
  'great-tit.png',
  'kingfisher.png',
  'notes.txt',
  'robin.png',
]

const mockFolder = (files: string[]) => {
  vi.mocked(readdirSync).mockReturnValue(files as never)
}

/** Every value the picker can return, by sweeping Math.random across [0, 1). */
const allPicks = (steps = 60) => {
  const picks = new Set<string>()
  for (let i = 0; i < steps; i++) {
    vi.spyOn(Math, 'random').mockReturnValue(i / steps)
    const bird = getPageBird()
    if (bird) picks.add(bird.src)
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

describe('getPageBird', () => {
  it('reads images from public/hero-footer-birds', () => {
    mockFolder(['robin.png'])
    getPageBird()
    expect(readdirSync).toHaveBeenCalledWith(BIRDS_DIR)
  })

  it('picks from every image in the folder and nothing else', () => {
    mockFolder(FOLDER_FILES)
    expect(allPicks()).toEqual(new Set([
      src('bluethroat.png'), src('crossbill.png'), src('great-tit.png'),
      src('kingfisher.png'), src('robin.png'),
    ]))
  })

  it('returns the photo with its name and pixel size', () => {
    mockFolder(['great-tit.png'])
    expect(getPageBird()).toEqual({ id: 'great-tit', src: src('great-tit.png'), name: 'Great tit', width: 1800, height: 1440 })
  })

  it('gives the bird an id from its file name, for per-bird sizing in CSS', () => {
    mockFolder(['Green_Bee-Eater.webp'])
    expect(getPageBird()?.id).toBe('green-bee-eater')
  })

  it('skips files whose size cannot be read', () => {
    mockFolder(['robin.png', 'broken.png'])
    vi.mocked(readPngSize).mockImplementation(file => String(file).endsWith('broken.png') ? null : SIZE)
    expect(allPicks()).toEqual(new Set([src('robin.png')]))
  })

  it('picks again on every call, so the hero and the footer get separate birds', () => {
    mockFolder(['kingfisher.png', 'robin.png'])
    vi.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValueOnce(0.99)
    expect([getPageBird()?.src, getPageBird()?.src]).toEqual([src('kingfisher.png'), src('robin.png')])
  })

  it('returns null when the folder has no images', () => {
    mockFolder(['notes.txt'])
    expect(getPageBird()).toBeNull()
  })

  it('returns null when the folder is missing', () => {
    vi.mocked(readdirSync).mockImplementation(() => { throw new Error('ENOENT') })
    expect(getPageBird()).toBeNull()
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
