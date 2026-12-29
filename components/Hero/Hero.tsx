import Image from 'next/image'
import { PAGE_H1 } from '@/lib/seo/pageHeadings'
import { Button } from '@/components/ui/buttons/Button'
import { getPageBird } from '@/lib/footer-birds'
import { ROUTES } from '@/utils/routes'
import styles from './Hero.module.css'

const SUBHEADING = 'Знакомим людей с птицами. Организуем бердвотчерские прогулки в Москве и поездки по миру. Повышаем квалификацию через BirdID'

/** Content width on mobile; the 600px bird box on desktop. */
const BIRD_SIZES = '(min-width: 1248px) 600px, 100vw'

export const Hero = () => {
  const bird = getPageBird()

  return (
  <section className={styles.hero}>
    <h1 className={`text-display ${styles.heading}`}>{PAGE_H1.home}</h1>

    {/* Image: full width between heading and subtext on mobile; pinned bottom-right on desktop */}
    <div data-testid="hero-media" className={styles.heroMedia}>
      {bird && (
        <Image
          src={bird.src}
          alt={bird.name}
          width={bird.width}
          height={bird.height}
          sizes={BIRD_SIZES}
          priority
          className={styles.birdImage}
        />
      )}
    </div>

    <p className={`text-body-l ${styles.subheading}`}>{SUBHEADING}</p>

    <Button as="a" href={ROUTES.walks} size="lg" fullWidth className={styles.cta}>
      Выбрать прогулку
    </Button>
  </section>
  )
}
