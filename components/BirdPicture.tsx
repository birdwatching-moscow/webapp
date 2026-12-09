import { getImageProps } from 'next/image'
import type { HeroBird } from '@/lib/footer-birds'

/** Matches the site-wide desktop breakpoint used in the CSS modules. */
const DESKTOP_MEDIA = '(min-width: 1248px)'
const MOBILE_SIZES = '100vw'
/** Desktop hero files are exported at 2× the size they appear at in the mockup. */
const DESKTOP_PIXEL_DENSITY = 2

type BirdPictureProps = {
  bird: HeroBird
  className?: string
  /** Above-the-fold images load eagerly with high fetch priority. */
  eager?: boolean
}

/**
 * Art-directed bird image: the desktop photo at half its pixel size above the
 * breakpoint, the bird's mobile image below it. Server Component — no client JS.
 */
export const BirdPicture = ({ bird, className, eager = false }: BirdPictureProps) => {
  const { desktop, mobile } = bird
  const desktopWidth = Math.round(desktop.width / DESKTOP_PIXEL_DENSITY)
  const desktopHeight = Math.round(desktop.height / DESKTOP_PIXEL_DENSITY)
  const desktopSizes = `${desktopWidth}px`

  const {
    props: { srcSet: desktopSrcSet },
  } = getImageProps({
    src: desktop.src,
    alt: desktop.name,
    width: desktopWidth,
    height: desktopHeight,
    sizes: desktopSizes,
  })

  const {
    props: { srcSet: mobileSrcSet, ...imgProps },
  } = getImageProps({
    src: mobile.src,
    alt: desktop.name,
    width: mobile.width,
    height: mobile.height,
    sizes: MOBILE_SIZES,
    loading: eager ? 'eager' : 'lazy',
    fetchPriority: eager ? 'high' : 'auto',
  })

  return (
    <picture>
      <source
        media={DESKTOP_MEDIA}
        srcSet={desktopSrcSet}
        sizes={desktopSizes}
        width={desktopWidth}
        height={desktopHeight}
      />
      <img {...imgProps} srcSet={mobileSrcSet} alt={desktop.name} className={className} />
    </picture>
  )
}
