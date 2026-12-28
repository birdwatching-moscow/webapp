import type { GalleryItem } from '@/types/gallery'

const asString = (value: unknown): string => (typeof value === 'string' ? value : '')

/**
 * Reads a stored gallery entry. Entries saved before the split were { url, info },
 * with species and photographer in one field: info becomes the species, so they
 * render as before, and an admin can split it in the form.
 */
export const normalizeGalleryItem = (raw: unknown): GalleryItem => {
  const item = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  return {
    url: asString(item.url),
    species: asString(item.species) || asString(item.info),
    author: asString(item.author),
  }
}

/** The ⓘ caption: «Зимородок · Фото: Иван Петров», or whichever part is present. */
export const galleryCaption = ({ species, author }: GalleryItem): string => {
  const parts = [species.trim(), author.trim() && `Фото: ${author.trim()}`].filter(Boolean)
  return parts.join(' · ')
}
