import { TeamMemberCard } from '@/components/cards/TeamMemberCard'
import { validPhotoUrl } from '@/utils/image'
import styles from './TeamMemberGrid.module.css'

export type TeamMemberGridItem = {
  id: number
  name: string
  photoUrl: string
  education: string | null
  achievements: string | null
  profileLinks: string[]
}

type Props = {
  members: TeamMemberGridItem[]
}

export const TeamMemberGrid = ({ members }: Props) => (
  <ul className={styles.grid}>
    {members.map((member) => (
      <li key={member.id} className={styles.item}>
        <TeamMemberCard
          name={member.name}
          role={member.education ?? ''}
          details={member.achievements ?? ''}
          imageUrl={validPhotoUrl(member.photoUrl) ?? '/placeholders/photo-placeholder.png'}
          imageAlt={member.name}
          ebirdHref={member.profileLinks[0]}
          className={styles.card}
        />
      </li>
    ))}
  </ul>
)
