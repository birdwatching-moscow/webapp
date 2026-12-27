import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { SORT_ASC } from '@/lib/constants'
import { capacityFormValue } from '@/lib/admin/ticketValues'
import { makeKey, makeKey as makeTicketKey } from '@/app/admin/walks/_sections/types'
import { ExpeditionEditForm } from './ExpeditionEditForm'
import type { ChecklistItem } from '@/app/admin/expeditions/_actions'
import { normalizeGalleryItem } from '@/utils/galleryItem'

export default async function EditExpeditionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  const [expedition, guides] = await Promise.all([
    prisma.expedition.findFirst({
      where: { id, status: { not: 'DELETED' } },
      select: {
        id:             true,
        title:          true,
        description:    true,
        startsAt:       true,
        endsAt:         true,
        coverPhotoUrl:    true,
        coverPhotoCredit: true,
        coverPhotoAlt:    true,
        galleryItems:     true,
        checklistItems: true,
        durationDays:   true,
        aboutTitle:     true,
        aboutText:      true,
        difficulty:     true,
        includedItems:  true,
        excludedItems:  true,
        totalSpots:     true,
        ticketTypes:    { orderBy: { sortOrder: 'asc' as const } },
        spotsLeft:      true,
        status:         true,
        guides:         { select: { id: true, name: true } },
        days:           { orderBy: { dayNumber: 'asc' } },
      },
    }),
    prisma.teamMember.findMany({ select: { id: true, name: true }, orderBy: SORT_ASC }),
  ])

  if (!expedition) notFound()

  function toDateOnly(date: Date) {
    return date.toISOString().slice(0, 10)
  }

  return (
    <ExpeditionEditForm
      expedition={{
        id:            expedition.id,
        title:         expedition.title,
        description:   expedition.description,
        startsAt:      toDateOnly(expedition.startsAt),
        endsAt:        expedition.endsAt ? toDateOnly(expedition.endsAt) : '',
        coverPhotoUrl:    expedition.coverPhotoUrl,
        coverPhotoCredit: expedition.coverPhotoCredit ?? null,
        coverPhotoAlt:    expedition.coverPhotoAlt ?? null,
        // Legacy { url, info } entries open with info in «Вид птицы» for the admin to split
        galleryItems:     Array.isArray(expedition.galleryItems) ? expedition.galleryItems.map(normalizeGalleryItem) : [],
        checklistItems: expedition.checklistItems as ChecklistItem[],
        durationDays:   expedition.durationDays,
        aboutTitle:     expedition.aboutTitle,
        aboutText:      expedition.aboutText,
        difficulty:     expedition.difficulty,
        includedItems:  expedition.includedItems,
        excludedItems:  expedition.excludedItems,
        ticketTypes:    expedition.ticketTypes.map(t => ({
          key: makeTicketKey(),
          name: t.name,
          priceRub: t.priceKopecks != null ? String(t.priceKopecks / 100) : '',
          capacity:  capacityFormValue(t.capacity),
          description: t.description ?? '',
        })),
        totalSpots:     expedition.totalSpots,
        spotsLeft:     expedition.spotsLeft,
        status:        expedition.status,
        guideIds:      expedition.guides.map(g => String(g.id)),
        days:          expedition.days.map(d => ({
          clientId:    makeKey(),
          dayNumber:   d.dayNumber,
          title:       d.title,
          description: d.description,
          photoUrl:    d.photoUrl ?? '',
          photoCredit: d.photoCredit ?? '',
        })),
      }}
      guides={guides}
    />
  )
}
