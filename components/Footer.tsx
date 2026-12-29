import Image from 'next/image'
import Link from 'next/link'
import { Logo } from '@/components/ui/logo/Logo'
import { getPageBird } from '@/lib/footer-birds'
import { ROUTES, TELEGRAM_URL } from '@/utils/routes'
import styles from './Footer.module.css'

const EVENTS_LINKS = [
  { label: 'Прогулки',    href: ROUTES.walks },
  { label: 'Экспедиции',  href: ROUTES.expeditions },
  { label: 'Частные',     href: ROUTES.private },
]

const OTHER_LINKS = [
  { label: 'О проекте',   href: ROUTES.about },
  { label: 'FAQ',         href: ROUTES.faq },
  { label: 'Книга',       href: ROUTES.book },
  { label: 'Сертификаты', href: ROUTES.certificates },
  { label: 'BirdID',      href: ROUTES.birdid },
  { label: 'СМИ о нас',   href: ROUTES.media },
  { label: 'Партнёры',    href: ROUTES.partners },
]

const CONTACT_LINKS: { label: string; href: string; external?: true }[] = [
  { label: 'birdwatching@mail.ru', href: 'mailto:birdwatching@mail.ru' },
  { label: 'ВКонтакте',           href: 'https://vk.ru/birdwatching_moscow',   external: true },
  { label: 'Телеграм',            href: TELEGRAM_URL,                         external: true },
]

/** Full width on mobile; a box at most 392px wide on desktop. */
const PHOTO_SIZES = '(min-width: 1248px) 392px, 100vw'

export const Footer = () => {
  const year = new Date().getFullYear()
  const bird = getPageBird()

  return (
    <footer className={styles.footer}>
      <div className={styles.mainRow}>
        <div className={styles.logoBlock}>
          <Logo />
          <p className={styles.tagline}>
            Знакомим людей с птицами и помогаем природе через образование.
          </p>
        </div>

        <div className={styles.birdPhoto}>
          {bird && (
            <Image
              src={bird.src}
              alt={bird.name}
              width={bird.width}
              height={bird.height}
              sizes={PHOTO_SIZES}
              className={styles.birdImage}
            />
          )}
        </div>

        <div className={styles.navSection}>
          <div className={styles.navRow}>
            <div className={styles.column}>
              <span className={styles.columnLabel}>СОБЫТИЯ</span>
              {EVENTS_LINKS.map(({ label, href }) => (
                <Link key={href} href={href} className={styles.link}>{label}</Link>
              ))}
            </div>

            <div className={styles.column}>
              <span className={styles.columnLabel}>ПРОЧЕЕ</span>
              {OTHER_LINKS.map(({ label, href }) => (
                <Link key={href} href={href} className={styles.link}>{label}</Link>
              ))}
            </div>
          </div>

          <div className={styles.column}>
            <span className={styles.columnLabel}>КОНТАКТЫ</span>
            {CONTACT_LINKS.map(({ label, href, external }) => (
              <a
                key={label}
                href={href}
                className={styles.link}
                {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              >{label}</a>
            ))}
          </div>
        </div>
      </div>

      <div className={styles.bottomBar}>
        <span>© {year}</span>
        <Link href={ROUTES.oferta}>Оферта</Link>
      </div>
    </footer>
  )
}
