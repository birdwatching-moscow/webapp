import { ROUTES } from '@/utils/routes'
import type { PAGE_TITLES } from '@/lib/seo/pageTitles'

/** Canonical path of every indexed static page. */
export const PAGE_PATHS = {
  home: ROUTES.home,
  walks: ROUTES.walks,
  expeditions: ROUTES.expeditions,
  birdid: ROUTES.birdid,
  about: ROUTES.about,
  faq: ROUTES.faq,
  private: ROUTES.private,
  privateParks: ROUTES.privateParks,
  privateConsultations: ROUTES.privateConsultations,
  privateLectures: ROUTES.privateLectures,
  certificates: ROUTES.certificates,
  book: ROUTES.book,
  media: ROUTES.media,
  partners: ROUTES.partners,
  oferta: ROUTES.oferta,
} as const satisfies Record<keyof typeof PAGE_TITLES, string>
