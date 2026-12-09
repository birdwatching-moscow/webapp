import Link from 'next/link'
import { BirdPicture } from '@/components/BirdPicture'
import { Logo } from '@/components/ui/logo/Logo'
import { getFooterBird } from '@/lib/footer-birds'
import { ROUTES } from '@/utils/routes'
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
]

const CONTACT_LINKS: { label: string; href: string; external?: true }[] = [
  { label: 'birdwatching@mail.ru', href: 'mailto:birdwatching@mail.ru' },
  { label: 'ВКонтакте',           href: 'https://vk.ru/birdwatching_moscow',   external: true },
  { label: 'Телеграм',            href: 'https://t.me/birdwatching_moscow',    external: true },
]

const DESKTOP_PHOTO_SIZE = { width: 355, height: 187 }
const MOBILE_PHOTO_SIZE = { width: 368, height: 190 }

export const Footer = () => {
  const year = new Date().getFullYear()
  const bird = getFooterBird()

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
            <BirdPicture
              bird={bird}
              desktopSize={DESKTOP_PHOTO_SIZE}
              mobileSize={MOBILE_PHOTO_SIZE}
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
