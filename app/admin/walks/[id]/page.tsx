import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { SORT_ASC } from '@/lib/constants'
import { toMoscowDatetimeLocal } from '@/lib/moscowTime'
import { WalkEditForm } from './WalkEditForm'

export default async function EditWalkPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  const [walk, guides] = await Promise.all([
    prisma.walk.findFirst({
      where: { id, status: { not: 'DELETED' } },
      include: {
        guide:       { select: { id: true, name: true } },
        ticketTypes: { orderBy: SORT_ASC },
        _count:      { select: { tickets: true } },
      },
    }),
    prisma.teamMember.findMany({ select: { id: true, name: true }, orderBy: SORT_ASC }),
  ])

  if (!walk) notFound()

  return (
    <WalkEditForm
      walk={{
        id:           walk.id,
        title:        walk.title,
        subtitle:     walk.subtitle,
        description:  walk.description,
        startsAt:     toMoscowDatetimeLocal(walk.startsAt),
        endsAt:       walk.endsAt ? toMoscowDatetimeLocal(walk.endsAt) : '',
        location:     walk.location,
        coverPhotoUrl: walk.coverPhotoUrl,
        coverPhotoCredit: walk.coverPhotoCredit ?? null,
        coverPhotoAlt: walk.coverPhotoAlt ?? null,
        guideId:      walk.guideId,
        status:       walk.status,
        reminderDaysBefore:   walk.reminderDaysBefore,
        ticketDateTime:       walk.ticketDateTime,
        meetingPoint:         walk.meetingPoint,
        directions:           walk.directions,
        accompaniment:        walk.accompaniment,
        importantInfo:        walk.importantInfo,
        ticketTypes:  walk.ticketTypes.map(t => ({
          name:         t.name,
          priceKopecks: t.priceKopecks,
          capacity:     t.capacity,
          description:  t.description,
        })),
        soldTickets:  walk._count.tickets,
      }}
      guides={guides}
    />
  )
}
