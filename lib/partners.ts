/** Extra inset some logos need inside their cell (see PartnerLogo.module.css). */
export type PartnerLogoInset = 'leica' | 'birdid' | 'sopr'

export type Partner = {
  src: string
  alt: string
  inset?: PartnerLogoInset
}

/**
 * Every logo in public/images/partners, in display order. /partners shows all
 * of them (a test checks the list matches the folder); the home page section
 * shows the first HOME_PARTNERS_COUNT.
 */
export const PARTNERS: readonly Partner[] = [
  { src: '/images/partners/biofak.png',        alt: 'Биологический факультет МГУ' },
  { src: '/images/partners/leica.png',         alt: 'Leica',                   inset: 'leica' },
  { src: '/images/partners/pg.png',            alt: 'Парк Горького' },
  { src: '/images/partners/birdid.png',        alt: 'Bird ID',                 inset: 'birdid' },
  { src: '/images/partners/macaulay.png',      alt: 'Macaulay Library' },
  { src: '/images/partners/elements.png',      alt: 'Элементы' },
  { src: '/images/partners/sopr.jpg',          alt: 'Союз охраны птиц России', inset: 'sopr' },
  { src: '/images/partners/astrkhanskiy.jpg',  alt: 'Астраханский государственный заповедник' },
  { src: '/images/partners/inaturalist.png',   alt: 'iNaturalist' },
  { src: '/images/partners/pechora.png',       alt: 'Печоро-Илычский заповедник' },
  { src: '/images/partners/polistovskiy.jpg',  alt: 'Полистовский заповедник' },
  { src: '/images/partners/stopokno.png',      alt: 'Целая птица.рф' },
  { src: '/images/partners/tamron.png',        alt: 'Tamron' },
  { src: '/images/partners/pervozdannaya.png', alt: 'Первозданная Россия' },
]

/** The home page section fills a 4×2 grid. */
export const HOME_PARTNERS_COUNT = 8

export const HOME_PARTNERS = PARTNERS.slice(0, HOME_PARTNERS_COUNT)
