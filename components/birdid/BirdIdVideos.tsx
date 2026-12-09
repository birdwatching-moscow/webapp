import { LectureVideoCard } from '@/components/private/LectureVideoCard'
import styles from './BirdIdVideos.module.css'

const HEADING = 'Послушайте наши лекции о курсе:'

const VIDEOS: Array<{ title: string; subtitle: string; videoUrl?: string; previewUrl?: string }> = [
  { title: 'Определение птиц по внешнему виду', subtitle: 'BirdID' },
  { title: 'Определение птиц по голосу', subtitle: 'BirdID' },
]

export const BirdIdVideos = () => (
  <section className={styles.section}>
    <h2 className={`text-h1 ${styles.heading}`}>{HEADING}</h2>
    <ul className={`${styles.list} scroll-x`}>
      {VIDEOS.map((video) => (
        <li key={video.title} className={`${styles.item} snap-start`}>
          <LectureVideoCard
            title={video.title}
            subtitle={video.subtitle}
            videoUrl={video.videoUrl}
            previewUrl={video.previewUrl}
          />
        </li>
      ))}
    </ul>
  </section>
)
