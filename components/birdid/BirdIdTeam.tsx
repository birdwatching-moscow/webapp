import { TeamMemberGrid } from '@/components/team/TeamMemberGrid'
import type { BirdIdTeamMember } from '@/lib/birdid'
import styles from './BirdIdTeam.module.css'

type Props = {
  members: BirdIdTeamMember[]
}

export const BirdIdTeam = ({ members }: Props) => {
  if (members.length === 0) return null

  return (
    <section className={styles.section}>
      <h2 className={`text-h1 ${styles.title}`}>Наша команда</h2>
      <TeamMemberGrid members={members} />
    </section>
  )
}
