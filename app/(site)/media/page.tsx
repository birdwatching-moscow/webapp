import { staticPageMetadata } from '@/lib/seo/staticPageMetadata'
import { PAGE_H1 } from '@/lib/seo/pageHeadings'
import { MediaPublicationsList } from '@/components/media/MediaPublicationsList'
import { SCIENTIFIC_PUBLICATIONS } from '@/lib/mediaPublications'
import styles from './media.module.css'


export const metadata = staticPageMetadata('media')

export default function MediaPage() {
  return (
    <main className="container">
      <section className={styles.hero}>
        <h1 className={styles.heading}>{PAGE_H1.media}</h1>
        <p className={styles.subtitle}>Здесь материалы для</p>
      </section>
      <MediaPublicationsList />
      <MediaPublicationsList
        publications={SCIENTIFIC_PUBLICATIONS}
        title="Научные и научно-популярные журналы"
      />
    </main>
  )
}
