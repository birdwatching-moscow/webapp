import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { SORT_ASC } from '@/lib/constants'
import { WalkEditForm } from './WalkEditForm'

export default async function EditWalkPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  const [walk, guides] = await Promise.all([
    prisma.walk.findFirst({
      where: { id, status: { not: 'DELETED' } },
      include: {
        guide:       { select: { id: true, name: true } },
        ticketTypes: { orderBy: SORT_ASC },
      },
    }),
    prisma.teamMember.findMany({ select: { id: true, name: true }, orderBy: SORT_ASC }),
  ])

  if (!walk) notFound()

  function toDatetimeLocal(date: Date) {
    return date.toISOString().slice(0, 16)
  }

  return (
    <WalkEditForm
      walk={{
        id:           walk.id,
        title:        walk.title,
        subtitle:     walk.subtitle,
        description:  walk.description,
        startsAt:     toDatetimeLocal(walk.startsAt),
        endsAt:       walk.endsAt ? toDatetimeLocal(walk.endsAt) : '',
        location:     walk.location,
        coverPhotoUrl: walk.coverPhotoUrl,
        coverPhotoCredit: walk.coverPhotoCredit ?? null,
        guideId:      walk.guideId,
        status:       walk.status,
        purchaseEmailSubject: walk.purchaseEmailSubject,
        purchaseEmailBody:    walk.purchaseEmailBody,
        emailSubject:         walk.emailSubject,
        emailBody:            walk.emailBody,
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
      }}
      guides={guides}
    />
  )
}
