import { MAX_COVER_PHOTO_ALT } from '@/lib/constants'
import { ActionError } from '@/lib/admin/actionResult'

/** Trims «Что на фото» for storage: empty becomes null, too long is an ActionError. */
export const normalizeCoverPhotoAlt = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim() ?? ''
  if (trimmed.length > MAX_COVER_PHOTO_ALT) {
    throw new ActionError(`Что на фото: не более ${MAX_COVER_PHOTO_ALT} символов.`)
  }
  return trimmed || null
}
