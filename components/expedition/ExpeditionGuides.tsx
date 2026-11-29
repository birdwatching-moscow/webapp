import { TeamMemberGrid } from '@/components/team/TeamMemberGrid'
import type { ExpeditionGuideRow } from '@/lib/expeditions'
import styles from './ExpeditionGuides.module.css'

type Props = {
  guides: ExpeditionGuideRow[]
}

export const ExpeditionGuides = ({ guides }: Props) => (
  <section className={styles.section}>
    <h2 className={`text-h1 ${styles.title}`}>Сопровождение</h2>
    <TeamMemberGrid members={guides} />
  </section>
)
