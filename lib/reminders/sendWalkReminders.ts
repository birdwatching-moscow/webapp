import { prisma } from '@/lib/prisma'
import { deliverMail } from '@/lib/mail'
import { createAppLogger } from '@/lib/appLogger'
import { moscowDayDiff } from '@/lib/moscowTime'
import { DEFAULT_REMINDER_DAYS, MAX_REMINDER_DAYS } from '@/lib/reminders/reminderDays'

const log = createAppLogger('reminders:walk')

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
/** The job runs hourly; the reminder goes out in the run one hour before exactly N days ahead. */
const RUN_INTERVAL_MS = HOUR_MS
/** A reminder is never sent less than this before the walk starts. */
const MIN_LEAD_MS = DAY_MS

export type WalkReminderResult = { sent: number; skipped: number; failed: number }

type Candidate = Awaited<ReturnType<typeof findCandidates>>[number]

type Group = {
  orderId: string
  walkId: string
  email: string
  ticketCount: number
  walk: Candidate['walk']
}

/** `D` — the earliest moment the reminder for this walk may be sent. */
export const reminderMoment = (startsAt: Date, daysBefore: number | null): Date =>
  new Date(startsAt.getTime() - (daysBefore ?? DEFAULT_REMINDER_DAYS) * DAY_MS - RUN_INTERVAL_MS)

/** `L` — the latest moment the reminder may be sent. */
export const reminderDeadline = (startsAt: Date): Date => new Date(startsAt.getTime() - MIN_LEAD_MS)

function findCandidates(now: Date) {
  return prisma.orderItem.findMany({
    where: {
      reminderSentAt: null,
      order: { status: 'PAID', user: { deletedAt: null } },
      walk: {
        status: 'ACTIVE',
        startsAt: {
          gte: new Date(now.getTime() + MIN_LEAD_MS),
          lte: new Date(now.getTime() + MAX_REMINDER_DAYS * DAY_MS + RUN_INTERVAL_MS),
        },
      },
    },
    select: {
      orderId: true,
      walkId: true,
      quantity: true,
      order: { select: { status: true, paidAt: true, user: { select: { email: true, deletedAt: true } } } },
      walk: {
        select: {
          title: true, startsAt: true, location: true, status: true, reminderDaysBefore: true,
          ticketDateTime: true, meetingPoint: true, directions: true, accompaniment: true, importantInfo: true,
        },
      },
    },
  })
}

function isDue(item: Candidate, now: Date): boolean {
  const { order, walk } = item
  if (walk.status !== 'ACTIVE' || order.status !== 'PAID' || order.user.deletedAt) return false
  const moment = reminderMoment(walk.startsAt, walk.reminderDaysBefore)
  if (now < moment || now > reminderDeadline(walk.startsAt)) return false
  // Late purchase: the purchase email already carried the same information.
  return order.paidAt != null && order.paidAt < moment
}

function groupByOrderAndWalk(items: Candidate[]): Group[] {
  const groups = new Map<string, Group>()
  for (const item of items) {
    const key = `${item.orderId}|${item.walkId}`
    const existing = groups.get(key)
    if (existing) existing.ticketCount += item.quantity
    else groups.set(key, {
      orderId: item.orderId,
      walkId: item.walkId,
      email: item.order.user.email,
      ticketCount: item.quantity,
      walk: item.walk,
    })
  }
  return [...groups.values()]
}

async function sendOne(group: Group, now: Date): Promise<'sent' | 'skipped' | 'failed'> {
  const { orderId, walkId, walk } = group
  // Atomic claim: of concurrent runs only one gets count > 0.
  const claim = await prisma.orderItem.updateMany({
    where: { orderId, walkId, reminderSentAt: null },
    data: { reminderSentAt: now },
  })
  if (claim.count === 0) return 'skipped'

  let ok = false
  try {
    ok = await deliverMail({
      to: group.email,
      kind: 'walk-reminder',
      data: {
        orderId,
        eventTitle: walk.title,
        startsAt: walk.startsAt.toISOString(),
        location: walk.location,
        ticketCount: String(group.ticketCount),
        daysLeft: String(moscowDayDiff(now, walk.startsAt)),
        ticketDateTime: walk.ticketDateTime ?? '',
        meetingPoint: walk.meetingPoint ?? '',
        directions: walk.directions ?? '',
        accompaniment: walk.accompaniment ?? '',
        importantInfo: walk.importantInfo ?? '',
      },
    })
  } catch (err) {
    log.error('walk reminder send threw', { orderId, walkId, err: String(err) })
  }
  if (ok) return 'sent'

  // Release the claim so the next hourly run retries.
  await prisma.orderItem.updateMany({
    where: { orderId, walkId, reminderSentAt: now },
    data: { reminderSentAt: null },
  })
  log.error('walk reminder not sent', { orderId, walkId })
  return 'failed'
}

export async function sendWalkReminders(now: Date): Promise<WalkReminderResult> {
  const items = await findCandidates(now)
  const due = items.filter(item => isDue(item, now))
  const result: WalkReminderResult = { sent: 0, skipped: items.length - due.length, failed: 0 }

  for (const group of groupByOrderAndWalk(due)) {
    result[await sendOne(group, now)] += 1
  }
  return result
}
