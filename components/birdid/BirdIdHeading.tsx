import { PAGE_H1 } from '@/lib/seo/pageHeadings'
import styles from './BirdIdHeading.module.css'

/** The /birdid h1: fixed text, so the page keeps it even when no course is in the database. */
export const BirdIdHeading = ({ className }: { className?: string }) => (
  <h1 className={['text-display', styles.title, className].filter(Boolean).join(' ')}>{PAGE_H1.birdid}</h1>
)
