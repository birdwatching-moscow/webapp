'use server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { isAdmin } from '@/lib/auth/permissions'
import { ensureUniqueSlug } from '@/lib/admin/slug'
import { capacityBelowSoldError } from '@/lib/admin/spots'
import { ticketTypesZeroPriceError, ticketTypesZeroCapacityError } from '@/lib/admin/ticketValues'
import { EventStatus, type OrderStatus } from '@/generated/prisma/client'
import { purchaseState, type PurchaseState } from '@/lib/admin/purchaseState'
import { SORT_ASC } from '@/lib/constants'
import { ORDER_STATUS_LABELS } from '@/lib/orderStatus'
import { parseMoscowDatetimeLocal } from '@/lib/moscowTime'
import { ActionError, runAction } from '@/lib/admin/actionResult'
import { normalizeCoverPhotoAlt } from '@/lib/admin/coverPhotoAlt'
import type { ActionResult } from '@/types/actionResult'
import { EXCEL_DATE_TIME_STYLE, resolveExportTimeZone, toExcelDateTime } from '@/lib/admin/exportDateTime'

const WALK_NOT_FOUND = 'Прогулка не найдена'
const PUBLISH_NEEDS_GUIDE = 'Нельзя опубликовать: не выбран гид'
const ACTIVE_WALK_NEEDS_GUIDE = 'У опубликованной прогулки должен быть гид'

function rejectZeroPrice(ticketTypes: TicketTypeInput[]) {
  const error = ticketTypesZeroPriceError(ticketTypes)
  if (error) throw new ActionError(error)
}

export type TicketTypeInput = {
  name: string
  priceKopecks: number | null
  capacity: number
  description?: string | null
}

export type UpdateWalkFullData = {
  title: string
  subtitle?: string
  description: string
  startsAt: string
  endsAt?: string
  coverPhotoUrl: string
  coverPhotoCredit?: string
  /** «Что на фото» — the cover's alt text */
  coverPhotoAlt?: string | null
  /** Null only for drafts: an active walk must keep its guide. */
  guideId: number | null
  ticketTypes: TicketTypeInput[]
  reminderDaysBefore?: number
  ticketDateTime?: string
  meetingPoint?: string
  directions?: string
  accompaniment?: string
  importantInfo?: string
}

export async function updateWalkFull(id: string, data: UpdateWalkFullData): Promise<ActionResult> {
  return runAction(async () => {
    const session = await requireAdmin()
    rejectZeroPrice(data.ticketTypes)
    const coverPhotoAlt = normalizeCoverPhotoAlt(data.coverPhotoAlt)
    const capacity = data.ticketTypes.reduce((sum, t) => sum + t.capacity, 0)
    const priceKopecks = data.ticketTypes[0]?.priceKopecks ?? 0
    await prisma.$transaction(async (tx) => {
      // Same row lock as checkout: no purchase can land between this count and the new capacity
      await tx.$executeRaw`SELECT id FROM "Walk" WHERE id = ${id} FOR UPDATE`
      const soldTickets = await tx.ticket.count({ where: { walkId: id } })
      const capacityError = capacityBelowSoldError(capacity, soldTickets)
      if (capacityError) throw new ActionError(capacityError)
      if (data.guideId === null) {
        const current = await tx.walk.findFirst({ where: { id }, select: { status: true } })
        if (current?.status === EventStatus.ACTIVE) throw new ActionError(ACTIVE_WALK_NEEDS_GUIDE)
      }

      await tx.walk.update({
        where: { id },
        data: {
          title: data.title,
          subtitle: data.subtitle ?? null,
          description: data.description,
          startsAt: parseMoscowDatetimeLocal(data.startsAt),
          endsAt: data.endsAt ? parseMoscowDatetimeLocal(data.endsAt) : null,
          coverPhotoUrl: data.coverPhotoUrl,
          coverPhotoCredit: data.coverPhotoCredit ?? null,
          coverPhotoAlt,
          guide:  data.guideId === null ? { disconnect: true } : { connect: { id: data.guideId } },
          priceKopecks,
          capacity,
          reminderDaysBefore: data.reminderDaysBefore ?? null,
          ticketDateTime: data.ticketDateTime ?? null,
          meetingPoint: data.meetingPoint ?? null,
          directions: data.directions ?? null,
          accompaniment: data.accompaniment ?? null,
          importantInfo: data.importantInfo ?? null,
          updatedBy: session.user.email ?? null,
        },
      })
      await tx.ticketType.deleteMany({ where: { walkId: id } })
      await tx.ticketType.createMany({
        data: data.ticketTypes.map((t, i) => ({
          walkId: id,
          name: t.name,
          priceKopecks: t.priceKopecks,
          capacity: t.capacity,
          description: t.description ?? null,
          sortOrder: i,
        })),
      })
    })
  })
}

async function requireAdmin() {
  const session = await auth()
  if (!session || !isAdmin(session.user.role)) throw new ActionError('Недостаточно прав')
  return session
}

export async function createWalkFull(data: UpdateWalkFullData): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const session = await requireAdmin()
    rejectZeroPrice(data.ticketTypes)
    const coverPhotoAlt = normalizeCoverPhotoAlt(data.coverPhotoAlt)
    const slug = await ensureUniqueSlug(data.title, async (s) => {
      const existing = await prisma.walk.findFirst({ where: { slug: s } })
      return existing != null
    })
    const capacity = data.ticketTypes.reduce((sum, t) => sum + t.capacity, 0)
    const priceKopecks = data.ticketTypes[0]?.priceKopecks ?? 0
    const walk = await prisma.walk.create({
      data: {
        slug,
        title: data.title,
        subtitle: data.subtitle ?? null,
        description: data.description,
        startsAt: parseMoscowDatetimeLocal(data.startsAt),
        endsAt: data.endsAt ? parseMoscowDatetimeLocal(data.endsAt) : null,
        // «Локация» was removed from the admin; the NOT NULL column keeps '' for new walks
        location: '',
        coverPhotoUrl: data.coverPhotoUrl,
        coverPhotoCredit: data.coverPhotoCredit ?? null,
        coverPhotoAlt,
        priceKopecks,
        capacity,
        guideId: data.guideId,
        reminderDaysBefore: data.reminderDaysBefore ?? null,
        ticketDateTime: data.ticketDateTime ?? null,
        meetingPoint: data.meetingPoint ?? null,
        directions: data.directions ?? null,
        accompaniment: data.accompaniment ?? null,
        importantInfo: data.importantInfo ?? null,
        createdBy: session.user.email ?? null,
      },
    })
    if (data.ticketTypes.length > 0) {
      await prisma.ticketType.createMany({
        data: data.ticketTypes.map((t, i) => ({
          walkId: walk.id,
          name: t.name,
          priceKopecks: t.priceKopecks,
          capacity: t.capacity,
          description: t.description ?? null,
          sortOrder: i,
        })),
      })
    }
    return { id: walk.id }
  })
}

export async function publishWalk(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const session = await requireAdmin()
    const walk = await prisma.walk.findFirst({ where: { id }, include: { ticketTypes: { select: { capacity: true } } } })
    if (!walk) throw new ActionError(WALK_NOT_FOUND)
    if (walk.status === EventStatus.ACTIVE) throw new ActionError('Прогулка уже опубликована')
    if (walk.guideId === null) throw new ActionError(PUBLISH_NEEDS_GUIDE)
    const capacityError = ticketTypesZeroCapacityError(walk.ticketTypes ?? [])
    if (capacityError) throw new ActionError(capacityError)
    let publishedBy = walk.publishedBy
    if (!publishedBy) {
      const userExists = await prisma.user.count({ where: { id: session.user.id } }) > 0
      if (userExists) publishedBy = session.user.id
    }
    await prisma.walk.update({
      where: { id },
      data: {
        status: EventStatus.ACTIVE,
        publishedAt: walk.publishedAt ?? new Date(),
        publishedBy,
      },
    })
  })
}

export async function cancelWalk(id: string): Promise<ActionResult> {
  return runAction(async () => {
    await requireAdmin()
    const walk = await prisma.walk.findFirst({ where: { id } })
    if (!walk) throw new ActionError(WALK_NOT_FOUND)
    if (walk.status !== EventStatus.ACTIVE) throw new ActionError('Нельзя отменить: прогулка не активна')
    await prisma.walk.update({ where: { id }, data: { status: EventStatus.CANCELLED } })
  })
}

export async function reactivateWalk(id: string): Promise<ActionResult> {
  return runAction(async () => {
    await requireAdmin()
    const walk = await prisma.walk.findFirst({ where: { id } })
    if (!walk) throw new ActionError(WALK_NOT_FOUND)
    if (walk.status !== EventStatus.CANCELLED) throw new ActionError('Прогулка не отменена')
    if (walk.startsAt <= new Date()) throw new ActionError('Нельзя вернуть в активные: время прогулки уже прошло')
    await prisma.walk.update({ where: { id }, data: { status: EventStatus.ACTIVE } })
  })
}

export async function deleteWalk(id: string): Promise<ActionResult> {
  return runAction(async () => {
    await requireAdmin()
    const walk = await prisma.walk.findFirst({ where: { id } })
    if (!walk) throw new ActionError(WALK_NOT_FOUND)

    const ticketCount = await prisma.ticket.count({ where: { walkId: id } })
    if (ticketCount > 0) throw new ActionError('Нельзя удалить прогулку с проданными билетами.')

    await prisma.walk.update({ where: { id }, data: { status: 'DELETED' } })
  })
}

export async function copyWalk(id: string): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    await requireAdmin()
    const walk = await prisma.walk.findFirst({
      where: { id },
      include: { ticketTypes: { orderBy: SORT_ASC } },
    })
    if (!walk) throw new ActionError(WALK_NOT_FOUND)

    const now = new Date()
    const newStartsAt = new Date(walk.startsAt)
    newStartsAt.setFullYear(now.getFullYear(), now.getMonth(), now.getDate() + 7)

    let newEndsAt: Date | null = null
    if (walk.endsAt) {
      const duration = walk.endsAt.getTime() - walk.startsAt.getTime()
      newEndsAt = new Date(newStartsAt.getTime() + duration)
    }

    const slug = await ensureUniqueSlug(walk.title, async (s) => {
      const existing = await prisma.walk.findFirst({ where: { slug: s } })
      return existing != null
    })

    const newWalk = await prisma.walk.create({
      data: {
        slug,
        title: walk.title,
        subtitle: walk.subtitle,
        description: walk.description,
        startsAt: newStartsAt,
        endsAt: newEndsAt,
        location: walk.location,
        coverPhotoUrl: walk.coverPhotoUrl,
        coverPhotoCredit: walk.coverPhotoCredit ?? null,
        coverPhotoAlt: walk.coverPhotoAlt,
        priceKopecks: walk.priceKopecks,
        capacity: walk.capacity,
        guideId: walk.guideId,
        reminderDaysBefore: walk.reminderDaysBefore,
        ticketDateTime: walk.ticketDateTime,
        meetingPoint: walk.meetingPoint,
        directions: walk.directions,
        accompaniment: walk.accompaniment,
        importantInfo: walk.importantInfo,
        status: EventStatus.DRAFT,
      },
    })

    if (walk.ticketTypes.length > 0) {
      await prisma.ticketType.createMany({
        data: walk.ticketTypes.map((t, i) => ({
          walkId: newWalk.id,
          name: t.name,
          priceKopecks: t.priceKopecks,
          capacity: t.capacity,
          description: t.description ?? null,
          sortOrder: i,
        })),
      })
    }

    return { id: newWalk.id }
  })
}

export async function exportWalkParticipants(walkId: string, timeZone?: string): Promise<{ b64: string; filename: string }> {
  await requireAdmin()

  const walk = await prisma.walk.findFirst({
    where: { id: walkId },
    select: { title: true, startsAt: true },
  })
  if (!walk) throw new Error(WALK_NOT_FOUND)

  const tickets = await prisma.ticket.findMany({
    where: { walkId },
    select: {
      createdAt: true,
      hasBinoculars: true,
      user: { select: { name: true, email: true } },
      order: {
        select: {
          status: true,
          paidAt: true,
          orderItems: {
            where: { walkId },
            select: { unitPriceKopecks: true },
          },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  })

  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Участники')

  const tz = resolveExportTimeZone(timeZone)

  ws.columns = [
    { header: 'Имя',                        key: 'name',         width: 30 },
    { header: 'Email',                       key: 'email',        width: 36 },
    { header: 'Статус',                      key: 'status',       width: 18 },
    { header: 'Сумма (₽)',                   key: 'price',        width: 14 },
    { header: `Дата покупки (${tz})`,        key: 'date',         width: 26, style: EXCEL_DATE_TIME_STYLE },
    { header: 'Бинокль',                     key: 'binoculars',   width: 12 },
  ]
  ws.getRow(1).font = { bold: true }

  for (const t of tickets) {
    const kopecks = t.order.orderItems[0]?.unitPriceKopecks ?? null
    ws.addRow({
      name:       t.user.name,
      email:      t.user.email,
      status:     ORDER_STATUS_LABELS[t.order.status],
      price:      kopecks != null ? kopecks / 100 : '',
      date:       toExcelDateTime(t.order.paidAt ?? t.createdAt, tz),
      binoculars: t.hasBinoculars == null ? '—' : t.hasBinoculars ? 'Да' : 'Нет',
    })
  }

  const buffer = await wb.xlsx.writeBuffer()
  const b64 = Buffer.from(buffer as ArrayBuffer).toString('base64')
  const dateStr = walk.startsAt.toISOString().slice(0, 10)
  const safeName = walk.title.replace(/[^\wа-яёА-ЯЁ\s-]/gi, '').trim().slice(0, 40)
  return { b64, filename: `участники-${safeName}-${dateStr}.xlsx` }
}

export type WalkPurchaseRow = {
  orderId: string
  buyerName: string
  buyerEmail: string
  ticketTypeName: string | null
  quantity: number
  amountKopecks: number
  orderStatus: OrderStatus
  state: PurchaseState
  createdAt: string
  paidAt: string | null
  expiresAt: string
  hasBinoculars: boolean | null
  /** A payment issue nobody has marked resolved yet (e.g. paid but oversold) */
  needsCheck: boolean
}

/**
 * Every purchase of the walk: paid, seats held by an unpaid order, and failed ones. Built from order items,
 * because a Ticket exists only once an order is paid.
 */
export async function getWalkPurchases(walkId: string): Promise<{ capacity: number; rows: WalkPurchaseRow[] }> {
  await requireAdmin()
  const [walk, items] = await Promise.all([
    prisma.walk.findFirst({ where: { id: walkId }, select: { capacity: true } }),
    prisma.orderItem.findMany({
      where: { walkId },
      select: {
        quantity: true,
        unitPriceKopecks: true,
        ticketTypeName: true,
        hasBinoculars: true,
        order: {
          select: {
            id: true,
            status: true,
            createdAt: true,
            paidAt: true,
            expiresAt: true,
            paymentIssue: true,
            paymentIssueResolvedAt: true,
            user: { select: { name: true, email: true } },
          },
        },
      },
      orderBy: { order: { createdAt: 'desc' } },
    }),
  ])
  if (!walk) throw new Error(WALK_NOT_FOUND)

  const now = new Date()
  return {
    capacity: walk.capacity,
    rows: items.map(i => ({
      orderId: i.order.id,
      buyerName: i.order.user.name,
      buyerEmail: i.order.user.email,
      ticketTypeName: i.ticketTypeName,
      quantity: i.quantity,
      amountKopecks: i.unitPriceKopecks * i.quantity,
      orderStatus: i.order.status,
      state: purchaseState(i.order.status, i.order.expiresAt, now),
      createdAt: i.order.createdAt.toISOString(),
      paidAt: i.order.paidAt?.toISOString() ?? null,
      expiresAt: i.order.expiresAt.toISOString(),
      hasBinoculars: i.hasBinoculars,
      needsCheck: i.order.paymentIssue != null && i.order.paymentIssueResolvedAt == null,
    })),
  }
}
