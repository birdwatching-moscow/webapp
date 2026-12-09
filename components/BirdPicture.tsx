import { getImageProps } from 'next/image'
import type { ResponsiveBird } from '@/lib/footer-birds'

/** Matches the site-wide desktop breakpoint used in the CSS modules. */
const DESKTOP_MEDIA = '(min-width: 1248px)'
const MOBILE_SIZES = '100vw'

type Size = { width: number; height: number }

type BirdPictureProps = {
  bird: ResponsiveBird
  /** Rendered box size on desktop — also used for the desktop `sizes` hint. */
  desktopSize: Size
  /** Rendered box size on mobile (width is fluid; only used for srcset/aspect). */
  mobileSize: Size
  className?: string
  /** Above-the-fold images load eagerly with high fetch priority. */
  eager?: boolean
}

/**
 * Art-directed bird image: the desktop photo above the breakpoint,
 * the mobile- variant below it. Server Component — no client JS.
 */
export const BirdPicture = ({ bird, desktopSize, mobileSize, className, eager = false }: BirdPictureProps) => {
  const loading = eager ? 'eager' : 'lazy'
  const fetchPriority = eager ? 'high' : 'auto'

  const {
    props: { srcSet: desktopSrcSet },
  } = getImageProps({
    src: bird.desktop.src,
    alt: bird.desktop.name,
    ...desktopSize,
    sizes: `${desktopSize.width}px`,
  })

  const {
    props: { srcSet: mobileSrcSet, ...imgProps },
  } = getImageProps({
    src: bird.mobile.src,
    alt: bird.desktop.name,
    ...mobileSize,
    sizes: MOBILE_SIZES,
    loading,
    fetchPriority,
  })

  return (
    <picture>
      <source media={DESKTOP_MEDIA} srcSet={desktopSrcSet} sizes={`${desktopSize.width}px`} />
      <img {...imgProps} srcSet={mobileSrcSet} alt={bird.desktop.name} className={className} />
    </picture>
  )
}
