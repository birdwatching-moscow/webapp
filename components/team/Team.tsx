import { PAGE_H1 } from '@/lib/seo/pageHeadings'
import { getTeamMembers } from '@/lib/team'
import { TeamMemberGrid } from '@/components/team/TeamMemberGrid'
import { VoronyeGnezdoBanner } from '@/components/VoronyeGnezdoBanner/VoronyeGnezdoBanner'
import styles from './Team.module.css'

const HERO_DESC =
  'Мы знакомим людей с птицами, организуем бердвотчерские прогулки в Москве и поездки по всему миру, обучаем специалистов и школьников, читаем лекции и делаем подкаст «Витю видел?». Наша миссия — помогать природе через образование людей. К нам приходят, чтобы узнать больше о птицах, научиться их различать, найти новое увлечение или просто провести время на природе в хорошей компании.'

export const Team = async () => {
  const members = await getTeamMembers()

  return (
    <main className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.heroContent}>
          <h1 className={styles.heroTitle}>{PAGE_H1.about}</h1>
          <p className={styles.heroDesc}>{HERO_DESC}</p>
        </div>
      </section>

      <section className={styles.teamSection}>
        <h2 className={styles.teamTitle}>Наша команда</h2>
        <TeamMemberGrid members={members} />
      </section>

      <section className={styles.noticeSection}>
        <VoronyeGnezdoBanner />
      </section>
    </main>
  )
}
