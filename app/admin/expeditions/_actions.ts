'use server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { isAdmin } from '@/lib/auth/permissions'
import { ensureUniqueSlug } from '@/lib/admin/slug'
import { spotsLeftError, withSpotsLeftLabel } from '@/lib/admin/spots'
import { EventStatus, Prisma } from '@/generated/prisma/client'
import { ActionError, runAction } from '@/lib/admin/actionResult'
import { normalizeCoverPhotoAlt } from '@/lib/admin/coverPhotoAlt'
import { ticketTypesZeroPriceError, ticketTypesZeroCapacityError } from '@/lib/admin/ticketValues'
import type { ActionResult } from '@/types/actionResult'

const MAX_EXPEDITION_GALLERY = 3
const EXPEDITION_NOT_FOUND = 'Экспедиция не найдена'

async function requireAdmin() {
  const session = await auth()
  if (!session || !isAdmin(session.user.role)) throw new ActionError('Недостаточно прав')
  return session
}

type DayInput = { clientId: string; dayNumber: number; title: string; description: string; photoUrl: string; photoCredit: string }
export type ChecklistItem = { title: string; text: string }
import type { GalleryItem } from '@/types/gallery'
export type { GalleryItem }
export type TicketTypeInput = { name: string; priceKopecks: number | null; capacity: number; description?: string | null }

type ExpeditionInput = {
  type: 'EXPEDITION'
  title: string
  description: string
  startsAt: string
  endsAt?: string
  coverPhotoUrl: string
  coverPhotoCredit?: string | null
  /** «Что на фото» — the cover's alt text */
  coverPhotoAlt?: string | null
  galleryItems: GalleryItem[]
  checklistItems: ChecklistItem[]
  durationDays?: number | null
  aboutTitle?: string | null
  aboutText?: string | null
  difficulty?: number | null
  includedItems?: string[]
  excludedItems?: string[]
  ticketTypes?: TicketTypeInput[]
  totalSpots: number
  spotsLeft: number
  guideIds: string[]
  days: DayInput[]
  slug?: string
}

function rejectZeroPrice(ticketTypes: TicketTypeInput[] = []) {
  const error = ticketTypesZeroPriceError(ticketTypes)
  if (error) throw new ActionError(error)
}

function validateGallery(items: GalleryItem[]) {
  if (items.length > MAX_EXPEDITION_GALLERY) {
    throw new ActionError(`Галерея: не более ${MAX_EXPEDITION_GALLERY} изображений.`)
  }
}

export async function createExpedition(input: ExpeditionInput): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const session = await requireAdmin()
    validateGallery(input.galleryItems)
    rejectZeroPrice(input.ticketTypes)
    const coverPhotoAlt = normalizeCoverPhotoAlt(input.coverPhotoAlt)

    const slug = input.slug ?? await ensureUniqueSlug(input.title, async (s) => {
      const existing = await prisma.expedition.findFirst({ where: { slug: s } })
      return existing != null
    })

    const expedition = await prisma.expedition.create({
      data: {
        slug,
        title: input.title,
        description: input.description,
        startsAt: new Date(input.startsAt),
        endsAt: input.endsAt ? new Date(input.endsAt) : null,
        coverPhotoUrl:    input.coverPhotoUrl,
        coverPhotoCredit: input.coverPhotoCredit ?? null,
        coverPhotoAlt,
        galleryItems:     input.galleryItems,
        checklistItems: input.checklistItems,
        durationDays:   input.durationDays ?? null,
        aboutTitle:    input.aboutTitle ?? null,
        aboutText:     input.aboutText ?? null,
        difficulty:    input.difficulty ?? null,
        createdBy:     session.user.email ?? null,
        includedItems: input.includedItems ?? [],
        excludedItems: input.excludedItems ?? [],
        totalSpots:    input.totalSpots,
        spotsLeft:     input.totalSpots,
        guides: { connect: input.guideIds.map((id) => ({ id: parseInt(id, 10) })) },
        days: {
          create: input.days.map((d) => ({
            dayNumber:   d.dayNumber,
            title:       d.title,
            description: d.description,
            photoUrl:    d.photoUrl || null,
            photoCredit: d.photoCredit || null,
          })),
        },
        ticketTypes: {
          create: (input.ticketTypes ?? []).map((t, i) => ({
            name: t.name,
            priceKopecks: t.priceKopecks,
            capacity: t.capacity,
            description: t.description ?? null,
            sortOrder: i,
          })),
        },
      },
    })
    return { id: expedition.id }
  })
}

function validateSpots(spotsLeft: number, totalSpots: number) {
  const error = spotsLeftError(spotsLeft, totalSpots)
  if (error) throw new ActionError(withSpotsLeftLabel(error))
}

export async function updateExpedition(id: string, input: ExpeditionInput): Promise<ActionResult> {
  return runAction(async () => {
    const session = await requireAdmin()
    validateGallery(input.galleryItems)
    validateSpots(input.spotsLeft, input.totalSpots)
    rejectZeroPrice(input.ticketTypes)
    const coverPhotoAlt = normalizeCoverPhotoAlt(input.coverPhotoAlt)

    // Days and ticket types are replaced: if the update fails, the deletes must roll back with it.
    await prisma.$transaction(async (tx) => {
      await tx.expeditionDay.deleteMany({ where: { expeditionId: id } })
      await tx.expeditionTicketType.deleteMany({ where: { expeditionId: id } })
      await tx.expedition.update({
        where: { id },
        data: {
          title: input.title,
          description: input.description,
          startsAt: new Date(input.startsAt),
          endsAt: input.endsAt ? new Date(input.endsAt) : null,
          coverPhotoUrl:    input.coverPhotoUrl,
          coverPhotoCredit: input.coverPhotoCredit ?? null,
          coverPhotoAlt,
          galleryItems:     input.galleryItems,
          checklistItems:   input.checklistItems,
          durationDays:     input.durationDays ?? null,
          aboutTitle:       input.aboutTitle ?? null,
          aboutText:        input.aboutText ?? null,
          difficulty:       input.difficulty ?? null,
          includedItems:    input.includedItems ?? [],
          excludedItems:    input.excludedItems ?? [],
          totalSpots:       input.totalSpots,
          spotsLeft:        input.spotsLeft,
          updatedBy:        session.user.email ?? null,
          guides: { set: input.guideIds.map((gid) => ({ id: parseInt(gid, 10) })) },
          days: {
            create: input.days.map((d) => ({
              dayNumber:   d.dayNumber,
              title:       d.title,
              description: d.description,
              photoUrl:    d.photoUrl || null,
              photoCredit: d.photoCredit || null,
            })),
          },
          ticketTypes: {
            create: (input.ticketTypes ?? []).map((t, i) => ({
              name: t.name,
              priceKopecks: t.priceKopecks,
              capacity: t.capacity,
              description: t.description ?? null,
              sortOrder: i,
            })),
          },
        },
      })
    })
  })
}

export async function publishExpedition(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const session = await requireAdmin()
    const expedition = await prisma.expedition.findFirst({ where: { id }, include: { ticketTypes: { select: { capacity: true } } } })
    if (!expedition) throw new ActionError(EXPEDITION_NOT_FOUND)
    if (expedition.status === EventStatus.ACTIVE) throw new ActionError('Экспедиция уже опубликована')
    const capacityError = ticketTypesZeroCapacityError(expedition.ticketTypes ?? [])
    if (capacityError) throw new ActionError(capacityError)
    let publishedBy = expedition.publishedBy
    if (!publishedBy) {
      const userExists = await prisma.user.count({ where: { id: session.user.id } }) > 0
      if (userExists) publishedBy = session.user.id
    }
    await prisma.expedition.update({
      where: { id },
      data: {
        status: EventStatus.ACTIVE,
        publishedAt: expedition.publishedAt ?? new Date(),
        publishedBy,
      },
    })
  })
}

export async function cancelExpedition(id: string): Promise<ActionResult> {
  return runAction(async () => {
    await requireAdmin()
    const expedition = await prisma.expedition.findFirst({ where: { id } })
    if (!expedition) throw new ActionError(EXPEDITION_NOT_FOUND)
    if (expedition.status !== EventStatus.ACTIVE) throw new ActionError('Нельзя отменить: экспедиция не активна')
    await prisma.expedition.update({ where: { id }, data: { status: EventStatus.CANCELLED } })
  })
}

export async function reactivateExpedition(id: string): Promise<ActionResult> {
  return runAction(async () => {
    await requireAdmin()
    const expedition = await prisma.expedition.findFirst({ where: { id } })
    if (!expedition) throw new ActionError(EXPEDITION_NOT_FOUND)
    if (expedition.status !== EventStatus.CANCELLED) throw new ActionError('Экспедиция не отменена')
    if (expedition.startsAt <= new Date()) throw new ActionError('Нельзя вернуть в активные: время экспедиции уже прошло')
    await prisma.expedition.update({ where: { id }, data: { status: EventStatus.ACTIVE } })
  })
}

export async function copyExpedition(id: string): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const session = await requireAdmin()
    const expedition = await prisma.expedition.findFirst({
      where: { id },
      include: {
        guides:      { select: { id: true } },
        days:        { orderBy: { dayNumber: 'asc' } },
        ticketTypes: { orderBy: { sortOrder: 'asc' } },
      },
    })
    if (!expedition) throw new ActionError(EXPEDITION_NOT_FOUND)

    const now = new Date()
    const newStartsAt = new Date(expedition.startsAt)
    newStartsAt.setFullYear(now.getFullYear(), now.getMonth(), now.getDate() + 7)

    let newEndsAt: Date | null = null
    if (expedition.endsAt) {
      const duration = expedition.endsAt.getTime() - expedition.startsAt.getTime()
      newEndsAt = new Date(newStartsAt.getTime() + duration)
    }

    const slug = await ensureUniqueSlug(expedition.title, async (s) => {
      const existing = await prisma.expedition.findFirst({ where: { slug: s } })
      return existing != null
    })

    const copy = await prisma.expedition.create({
      data: {
        slug,
        title:          expedition.title,
        description:    expedition.description,
        startsAt:       newStartsAt,
        endsAt:         newEndsAt,
        coverPhotoUrl:    expedition.coverPhotoUrl,
        coverPhotoCredit: expedition.coverPhotoCredit ?? null,
        coverPhotoAlt:    expedition.coverPhotoAlt,
        galleryItems:     expedition.galleryItems as Prisma.InputJsonValue,
        checklistItems: expedition.checklistItems as Prisma.InputJsonValue,
        durationDays:   expedition.durationDays,
        aboutTitle:     expedition.aboutTitle,
        aboutText:      expedition.aboutText,
        difficulty:     expedition.difficulty,
        includedItems:  expedition.includedItems,
        excludedItems:  expedition.excludedItems,
        totalSpots:     expedition.totalSpots,
        spotsLeft:      expedition.totalSpots,
        status:         'DRAFT',
        createdBy:      session.user.email ?? null,
        guides: { connect: expedition.guides.map(g => ({ id: g.id })) },
        days: {
          create: expedition.days.map(d => ({
            dayNumber:   d.dayNumber,
            title:       d.title,
            description: d.description,
            photoUrl:    d.photoUrl ?? null,
            photoCredit: d.photoCredit ?? null,
          })),
        },
      },
    })

    if (expedition.ticketTypes.length > 0) {
      await prisma.expeditionTicketType.createMany({
        data: expedition.ticketTypes.map((t, i) => ({
          expeditionId: copy.id,
          name:         t.name,
          priceKopecks: t.priceKopecks,
          capacity:     t.capacity,
          description:  t.description ?? null,
          sortOrder:    i,
        })),
      })
    }

    return { id: copy.id }
  })
}

export async function deleteExpedition(id: string): Promise<ActionResult> {
  return runAction(async () => {
    await requireAdmin()
    const requestCount = await prisma.request.count({ where: { expeditionId: id } })
    if (requestCount > 0) throw new ActionError('Нельзя удалить экспедицию с заявками.')
    await prisma.expedition.update({ where: { id }, data: { status: 'DELETED' } })
  })
}
