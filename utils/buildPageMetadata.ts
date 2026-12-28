import type { Metadata } from 'next'

export const SITE_NAME = 'Birdwatching Moscow'
export const OG_LOCALE = 'ru_RU'

export type ShareImage = { url: string; alt: string; width?: number; height?: number }

/** public/og/default.jpg: cut from home-walks.jpg at the size messengers expect for a large preview. */
export const DEFAULT_SHARE_IMAGE = {
  url: '/og/default.jpg',
  width: 1200,
  height: 630,
  alt: 'Участники прогулки наблюдают за птицами в бинокли',
} as const satisfies ShareImage

type PageMetadataInput = {
  title: string
  description: string
  /** Path without a query string; resolved against metadataBase from the root layout. */
  path: string
  image?: ShareImage
}

/**
 * Title, description, canonical URL and share preview of an indexed page.
 * Next.js merges `openGraph` shallowly (a page's object replaces the layout's),
 * so this always returns the complete object.
 */
export const buildPageMetadata = ({ title, description, path, image }: PageMetadataInput): Metadata => ({
  title,
  description,
  alternates: { canonical: path },
  openGraph: {
    type: 'website',
    locale: OG_LOCALE,
    siteName: SITE_NAME,
    title,
    description,
    url: path,
    images: [image?.url ? image : DEFAULT_SHARE_IMAGE],
  },
  twitter: { card: 'summary_large_image' },
})
