import { InfoCard } from '@/components/InfoCard/InfoCard'
import { ROUTES } from '@/utils/routes'
import { formatExpeditionDate } from '@/utils/formatExpeditionDate'
import { coverAlt } from '@/utils/coverAlt'
import type { ExpeditionCardRow } from '@/lib/expeditions'

interface ExpeditionCardProps {
  expedition: ExpeditionCardRow
}

export const ExpeditionCard = ({ expedition }: ExpeditionCardProps) => (
  <InfoCard
    href={ROUTES.expedition(expedition.slug)}
    imageSrc={expedition.coverPhotoUrl}
    imageAlt={coverAlt(expedition)}
    label={formatExpeditionDate(expedition.startsAt, expedition.endsAt)}
    title={expedition.title}
    description={expedition.description}
  />
)
