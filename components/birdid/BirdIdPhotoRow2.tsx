import { PhotoCard } from '@/components/PhotoCard/PhotoCard'
import { IMAGE_SIZES } from '@/utils/imageSizes'
import styles from './BirdIdPhotoRow2.module.css'

const PHOTOS = [
  {
    src: '/images/birdid/birdid-row2-1.jpg',
    alt: 'Участница курса BirdID наблюдает за птицами',
    caption: 'Ольга Ерёменко, BirdID-2022',
  },
  {
    src: '/images/birdid/birdid-row2-2.jpg',
    alt: 'Участница курса BirdID с биноклем в поле',
    caption: 'Татьяна Григорьева, BirdID-2022',
  },
  {
    src: '/images/birdid/birdid-row2-3.jpg',
    alt: 'Участники курса BirdID на полевом занятии',
    caption: 'Елена Диментова, BirdID-2017',
  },
  {
    src: '/images/birdid/birdid-row2-4.jpg',
    alt: 'Студенты курса BirdID наблюдают птиц',
    caption: 'Вероника Самоцкая, BirdID-2017',
  },
  {
    src: '/images/birdid/birdid-row2-5.jpg',
    alt: 'Полевое занятие курса BirdID',
    caption: 'Вероника Самоцкая, BirdID-2019',
  },
  {
    src: '/images/birdid/birdid-row2-6.jpg',
    alt: 'Участники курса BirdID в природе',
    caption: 'Вероника Самоцкая, BirdID-2019',
  },
  {
    src: '/images/birdid/birdid-row2-7.jpg',
    alt: 'Студенты курса BirdID определяют птиц',
    caption: 'Вероника Самоцкая, BirdID-2017',
  },
  {
    src: '/images/birdid/birdid-row2-8.jpg',
    alt: 'Занятие курса BirdID на природе',
    caption: 'Автор неизвестен, BirdID-2017',
  },
] as const

const SMALL_COUNT = 6

export const BirdIdPhotoRow2 = () => (
  <section className={styles.section}>
    <ul className={`${styles.list} scroll-x`}>
      {PHOTOS.map((photo, i) => (
        <li
          key={photo.src}
          className={`${styles.item} snap-start ${i >= SMALL_COUNT ? styles.itemLarge : ''}`}
        >
          <PhotoCard
            src={photo.src}
            alt={photo.alt}
            caption={photo.caption}
            className={styles.photo}
            sizes={i >= SMALL_COUNT ? IMAGE_SIZES.cardHalf : IMAGE_SIZES.cardThird}
          />
        </li>
      ))}
    </ul>
  </section>
)
