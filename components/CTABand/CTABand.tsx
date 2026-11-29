import type { ReactNode } from 'react'
import { Button } from '@/components/ui/buttons/Button'
import styles from './CTABand.module.css'

interface CTABandProps {
  title: string
  description: ReactNode
  buttonLabel?: string
  href?: string
  className?: string
}

export const CTABand = ({ title, description, buttonLabel, href, className }: CTABandProps) => (
  <div data-testid="cta-band" className={`${styles.band}${className ? ` ${className}` : ''}`}>
    <div className={styles.group}>
      <h2 className={`text-h2 ${styles.title}`}>{title}</h2>
      <p className={styles.description}>{description}</p>
    </div>
    {buttonLabel && href && (
      <Button as="a" size="lg" fullWidth href={href} className={styles.cta}>
        {buttonLabel}
      </Button>
    )}
  </div>
)
