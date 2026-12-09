import { BirdPicture } from '@/components/BirdPicture'
import { Button } from '@/components/ui/buttons/Button'
import { getHeroBird } from '@/lib/footer-birds'
import { ROUTES } from '@/utils/routes'
import styles from './Hero.module.css'

const HEADING = 'Помогаем природе через образование людей'
const SUBHEADING = 'Знакомим людей с птицами. Организуем бердвотчерские прогулки в Москве и поездки по миру. Повышаем квалификацию через BirdID'

export const Hero = () => {
  const bird = getHeroBird()

  return (
  <section className={styles.hero}>
    <h1 className={`text-display ${styles.heading}`}>{HEADING}</h1>

    {/* Image: full width between heading and subtext on mobile; pinned bottom-right on desktop */}
    <div
      data-testid="hero-media"
      data-inset={bird?.insetRight ? 'right' : undefined}
      className={styles.heroMedia}
    >
      {bird && <BirdPicture bird={bird} className={styles.birdImage} eager />}
    </div>

    <p className={`text-body-l ${styles.subheading}`}>{SUBHEADING}</p>

    <Button as="a" href={ROUTES.walks} size="lg" fullWidth className={styles.cta}>
      Выбрать прогулку
    </Button>
  </section>
  )
}
