import { describe, it, expect, vi, afterEach } from 'vitest'
import path from 'path'
import { readdirSync } from 'fs'
import { nameFromFilename, getHeroBird, getFooterBird } from '@/lib/footer-birds'

vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs')>()
  return { ...actual, readdirSync: vi.fn() }
})

const FOLDER_FILES = [
  'great-tit.png',
  'hero-crossbill.png',
  'hero-robin.png',
  'kingfisher.png',
  'mobile-great-tit.png',
  'mobile-kingfisher.png',
  'notes.txt',
]

const mockFolder = (files: string[]) => {
  vi.mocked(readdirSync).mockReturnValue(files as never)
}

/** Every desktop src a picker can return, by sweeping Math.random across [0, 1). */
const allDesktopPicks = (pick: () => { desktop: { src: string } } | null, steps = 50) => {
  const picks = new Set<string>()
  for (let i = 0; i < steps; i++) {
    vi.spyOn(Math, 'random').mockReturnValue(i / steps)
    const bird = pick()
    if (bird) picks.add(bird.desktop.src)
  }
  return picks
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('getFooterBird', () => {
  it('reads images from public/hero-footer-birds', () => {
    mockFolder(['kingfisher.png'])
    getFooterBird()
    expect(readdirSync).toHaveBeenCalledWith(path.join(process.cwd(), 'public', 'hero-footer-birds'))
  })

  it('picks desktop images only from unprefixed birds (no hero-, no mobile-)', () => {
    mockFolder(FOLDER_FILES)
    expect(allDesktopPicks(getFooterBird)).toEqual(
      new Set(['/hero-footer-birds/great-tit.png', '/hero-footer-birds/kingfisher.png']),
    )
  })

  it('uses the matching mobile- variant for mobile', () => {
    mockFolder(FOLDER_FILES)
    for (let i = 0; i < 10; i++) {
      vi.spyOn(Math, 'random').mockReturnValue(i / 10)
      const bird = getFooterBird()
      const file = bird!.desktop.src.split('/').pop()
      expect(bird!.mobile.src).toBe(`/hero-footer-birds/mobile-${file}`)
    }
  })

  it('falls back to the desktop image on mobile when no mobile- images exist', () => {
    mockFolder(['kingfisher.png'])
    const bird = getFooterBird()
    expect(bird).toEqual({
      desktop: { src: '/hero-footer-birds/kingfisher.png', name: 'Kingfisher' },
      mobile: { src: '/hero-footer-birds/kingfisher.png', name: 'Kingfisher' },
    })
  })

  it('returns null when only hero- and mobile- images exist', () => {
    mockFolder(['hero-robin.png', 'mobile-kingfisher.png'])
    expect(getFooterBird()).toBeNull()
  })

  it('returns null when the folder is missing', () => {
    vi.mocked(readdirSync).mockImplementation(() => { throw new Error('ENOENT') })
    expect(getFooterBird()).toBeNull()
  })
})

describe('getHeroBird', () => {
  it('picks desktop images from hero- and unprefixed birds, never mobile-', () => {
    mockFolder(FOLDER_FILES)
    expect(allDesktopPicks(getHeroBird)).toEqual(
      new Set([
        '/hero-footer-birds/great-tit.png',
        '/hero-footer-birds/hero-crossbill.png',
        '/hero-footer-birds/hero-robin.png',
        '/hero-footer-birds/kingfisher.png',
      ]),
    )
  })

  it('uses the matching mobile- variant for an unprefixed bird', () => {
    mockFolder(['kingfisher.png', 'mobile-great-tit.png', 'mobile-kingfisher.png'])
    expect(getHeroBird()?.mobile.src).toBe('/hero-footer-birds/mobile-kingfisher.png')
  })

  it('uses a mobile- image for a hero- bird that has no mobile variant', () => {
    mockFolder(['hero-robin.png', 'mobile-great-tit.png'])
    expect(getHeroBird()).toEqual({
      desktop: { src: '/hero-footer-birds/hero-robin.png', name: 'Robin' },
      mobile: { src: '/hero-footer-birds/mobile-great-tit.png', name: 'Great tit' },
    })
  })

  it('falls back to the desktop image on mobile when no mobile- images exist', () => {
    mockFolder(['hero-swift.png'])
    expect(getHeroBird()?.mobile.src).toBe('/hero-footer-birds/hero-swift.png')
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
})
