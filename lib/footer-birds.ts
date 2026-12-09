import { readdirSync } from 'fs'
import path from 'path'
import { readPngSize } from '@/lib/imageSize'

const BIRDS_FOLDER = 'hero-footer-birds'
const BIRDS_DIR = path.join(process.cwd(), 'public', BIRDS_FOLDER)
const SUPPORTED = /\.(jpg|jpeg|png|webp|avif)$/i
const MOBILE_PREFIX = 'mobile-'
const PREFIX = /^(mobile-)?(hero-)?/

/** Desktop hero birds the mockup sets in from the right edge (by file name without extension). */
const INSET_RIGHT_BIRDS = new Set(['hero-swift'])

export function nameFromFilename(filename: string): string {
  return filename
    .replace(PREFIX, '')
    .replace(SUPPORTED, '')
    .replace(/[-_]+/g, ' ')
    .replace(/^\p{L}/u, c => c.toUpperCase())
}

/** A bird image with its pixel size as stored on disk. */
export type BirdPhoto = { src: string; name: string; width: number; height: number }

/** Hero bird: desktop file, the image shown below the desktop breakpoint, and its placement. */
export type HeroBird = { desktop: BirdPhoto; mobile: BirdPhoto; insetRight: boolean }

const stripExtension = (file: string) => file.replace(SUPPORTED, '')

const pickRandom = <T>(items: T[]): T => items[Math.floor(Math.random() * items.length)]

/** Every readable bird image in the folder, by file name. Files without a readable size are skipped. */
const readBirdPhotos = (): Map<string, BirdPhoto> | null => {
  try {
    const files = readdirSync(BIRDS_DIR).filter(f => SUPPORTED.test(f)).sort()
    const photos = new Map<string, BirdPhoto>()
    for (const file of files) {
      const size = readPngSize(path.join(BIRDS_DIR, file))
      if (!size) continue
      photos.set(file, { src: `/${BIRDS_FOLDER}/${file}`, name: nameFromFilename(file), ...size })
    }
    return photos
  } catch {
    return null
  }
}

const isMobile = (file: string) => file.startsWith(MOBILE_PREFIX)

/** The bird's own mobile- file, else the same desktop image — never a different bird. */
const mobileFor = (desktopFile: string, photos: Map<string, BirdPhoto>): BirdPhoto => {
  const base = stripExtension(desktopFile)
  const match = [...photos.keys()].find(f => stripExtension(f) === `${MOBILE_PREFIX}${base}`)
  return photos.get(match ?? desktopFile) as BirdPhoto
}

/** Hero: hero- birds and unprefixed birds on desktop, each with its own mobile image. */
export function getHeroBird(): HeroBird | null {
  const photos = readBirdPhotos()
  if (!photos) return null
  const candidates = [...photos.keys()].filter(f => !isMobile(f))
  if (candidates.length === 0) return null

  const desktopFile = pickRandom(candidates)
  return {
    desktop: photos.get(desktopFile) as BirdPhoto,
    mobile: mobileFor(desktopFile, photos),
    insetRight: INSET_RIGHT_BIRDS.has(stripExtension(desktopFile)),
  }
}

/** Footer: any mobile- bird, on every screen size. */
export function getFooterBird(): BirdPhoto | null {
  const photos = readBirdPhotos()
  if (!photos) return null
  const candidates = [...photos.keys()].filter(isMobile)
  if (candidates.length === 0) return null
  return photos.get(pickRandom(candidates)) as BirdPhoto
}
