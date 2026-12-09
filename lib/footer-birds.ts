import { readdirSync } from 'fs'
import path from 'path'

const BIRDS_FOLDER = 'hero-footer-birds'
const BIRDS_DIR = path.join(process.cwd(), 'public', BIRDS_FOLDER)
const SUPPORTED = /\.(jpg|jpeg|png|webp|avif)$/i
const HERO_PREFIX = 'hero-'
const MOBILE_PREFIX = 'mobile-'
const PREFIX = /^(hero|mobile)-/

export function nameFromFilename(filename: string): string {
  return filename
    .replace(PREFIX, '')
    .replace(SUPPORTED, '')
    .replace(/[-_]+/g, ' ')
    .replace(/^\p{L}/u, c => c.toUpperCase())
}

export type BirdPhoto = { src: string; name: string }

/** Desktop image plus the image shown below the desktop breakpoint. */
export type ResponsiveBird = { desktop: BirdPhoto; mobile: BirdPhoto }

type BirdFiles = { hero: string[]; shared: string[]; mobile: string[] }

const toPhoto = (file: string): BirdPhoto => ({
  src: `/${BIRDS_FOLDER}/${file}`,
  name: nameFromFilename(file),
})

const pickRandom = <T>(items: T[]): T => items[Math.floor(Math.random() * items.length)]

const stripExtension = (file: string) => file.replace(SUPPORTED, '')

const readBirdFiles = (): BirdFiles | null => {
  try {
    const files = readdirSync(BIRDS_DIR).filter(f => SUPPORTED.test(f)).sort()
    return {
      hero: files.filter(f => f.startsWith(HERO_PREFIX)),
      mobile: files.filter(f => f.startsWith(MOBILE_PREFIX)),
      shared: files.filter(f => !PREFIX.test(f)),
    }
  } catch {
    return null
  }
}

/** Matching mobile-<name> variant, else any mobile- image, else the desktop image itself. */
const pickMobileFile = (desktopFile: string, mobileFiles: string[]): string => {
  const base = stripExtension(desktopFile)
  const match = mobileFiles.find(f => stripExtension(f) === `${MOBILE_PREFIX}${base}`)
  if (match) return match
  return mobileFiles.length > 0 ? pickRandom(mobileFiles) : desktopFile
}

const pickBird = (candidates: string[], mobileFiles: string[]): ResponsiveBird | null => {
  if (candidates.length === 0) return null
  const desktopFile = pickRandom(candidates)
  return {
    desktop: toPhoto(desktopFile),
    mobile: toPhoto(pickMobileFile(desktopFile, mobileFiles)),
  }
}

/** Hero: hero- birds and unprefixed (shared) birds. */
export function getHeroBird(): ResponsiveBird | null {
  const files = readBirdFiles()
  return files && pickBird([...files.hero, ...files.shared], files.mobile)
}

/** Footer: unprefixed (shared) birds only. */
export function getFooterBird(): ResponsiveBird | null {
  const files = readBirdFiles()
  return files && pickBird(files.shared, files.mobile)
}
