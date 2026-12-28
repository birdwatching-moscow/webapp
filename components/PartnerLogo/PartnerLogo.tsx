import Image from 'next/image'
import type { Partner } from '@/lib/partners'
import styles from './PartnerLogo.module.css'

interface PartnerLogoProps {
  partner: Partner
  /** `sizes` for next/image; depends on the grid the logo sits in. */
  sizes: string
}

/** Fills its parent cell; the parent sets the cell's size. */
export const PartnerLogo = ({ partner, sizes }: PartnerLogoProps) => (
  <a href="#" target="_blank" rel="noopener noreferrer" className={styles.logoLink}>
    <span className={[styles.imgFrame, partner.inset ? styles[partner.inset] : ''].filter(Boolean).join(' ')}>
      <Image src={partner.src} alt={partner.alt} fill sizes={sizes} className={styles.logo} placeholder="empty" />
    </span>
  </a>
)
