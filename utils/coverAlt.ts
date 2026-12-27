type CoverAltSource = { coverPhotoAlt?: string | null; title: string }

/** The cover's alt text: «Что на фото» when filled in, otherwise the event title. */
export const coverAlt = ({ coverPhotoAlt, title }: CoverAltSource): string =>
  coverPhotoAlt?.trim() || title
