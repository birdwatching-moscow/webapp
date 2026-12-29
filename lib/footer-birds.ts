import { readdirSync } from 'fs'
import path from 'path'
import { readPngSize } from '@/lib/imageSize'

const BIRDS_FOLDER = 'hero-footer-birds'
const BIRDS_DIR = path.join(process.cwd(), 'public', BIRDS_FOLDER)
const SUPPORTED = /\.(jpg|jpeg|png|webp|avif)$/i

export function nameFromFilename(filename: string): string {
  return filename
    .replace(SUPPORTED, '')
    .replace(/[-_]+/g, ' ')
    .replace(/^\p{L}/u, c => c.toUpperCase())
}

/** A bird image with its pixel size as stored on disk. */
export type BirdPhoto = { src: string; name: string; width: number; height: number }

const pickRandom = <T>(items: T[]): T => items[Math.floor(Math.random() * items.length)]

/** Every bird image in the folder with a readable size; null if the folder is missing. */
const readBirdPhotos = (): BirdPhoto[] | null => {
  try {
    return readdirSync(BIRDS_DIR)
      .filter(f => SUPPORTED.test(f))
      .sort()
      .flatMap(file => {
        const size = readPngSize(path.join(BIRDS_DIR, file))
        return size ? [{ src: `/${BIRDS_FOLDER}/${file}`, name: nameFromFilename(file), ...size }] : []
      })
  } catch {
    return null
  }
}

/**
 * A random bird. Hero and footer share the files but each call picks on its
 * own, so the two usually show different birds.
 */
export const getPageBird = (): BirdPhoto | null => {
  const photos = readBirdPhotos()
  if (!photos || photos.length === 0) return null
  return pickRandom(photos)
}
