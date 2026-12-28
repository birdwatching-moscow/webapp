import { NextResponse } from 'next/server'
import { readAttribution, type Attribution } from '@/lib/attribution/capture'
import { auth } from '@/lib/auth'
import { enforceRateLimit } from '@/lib/api/withRateLimit'
import { kopecksToString } from '@/lib/payments/money'
import { buildStartPayment } from '@/lib/payments/robokassa/startPayment'
import { env } from '@/lib/env'
import { validateRequest } from '@/lib/api/validate'
import { checkoutBodySchema } from '@/lib/validation/checkout'
import {
  PAYMENT_HOLD_MINUTES,
  HTTP_STATUS_CONFLICT,
  HTTP_STATUS_NOT_FOUND,
  HTTP_STATUS_UNAUTHORIZED,
  HTTP_STATUS_BAD_GATEWAY,
} from '@/lib/constants'
import { EventStatus } from '@/generated/prisma/client'
import type { Prisma } from '@/generated/prisma/client'
import { createAppLogger } from '@/lib/appLogger'
import { HOLDING_ORDER_STATUSES } from '@/lib/orderStatus'
import { CHECKOUT_ERROR_CODE } from '@/types/checkout'
import { ROUTES } from '@/utils/routes'
import type { CheckoutErrorCode, CheckoutPayment, WalkSnapshot, CreatedOrder, OrderLineItem } from '@/types/checkout'

const log = createAppLogger('checkout')

const MS_PER_MINUTE = 60 * 1000

// NOTE: dynamic import so module resolution is deferred until the handler runs —
// required for the mocked '@/lib/prisma' module to resolve correctly in tests.
async function getPrisma() {
  return (await import('@/lib/prisma')).prisma
}

/**
 * Sold tickets plus seats held by unexpired unpaid orders. Call only after locking the Walk row
 * FOR UPDATE, so concurrent checkouts for the same walk count one after another.
 */
async function countTakenSeats(tx: Prisma.TransactionClient, walkId: string, now: Date): Promise<number> {
  const [soldCount, heldItems] = await Promise.all([
    tx.ticket.count({ where: { walkId } }),
    tx.orderItem.findMany({
      where: { walkId, order: { status: { in: [...HOLDING_ORDER_STATUSES] }, expiresAt: { gt: now } } },
      select: { quantity: true },
    }),
  ])
  return soldCount + heldItems.reduce((sum, item) => sum + item.quantity, 0)
}

/** A PENDING order whose payment could not be created must not keep its seats for the whole hold. */
async function releaseHold(orderId: string): Promise<void> {
  try {
    const prisma = await getPrisma()
    await prisma.$transaction(async (tx) => {
      await tx.order.updateMany({ where: { id: orderId, status: 'PENDING' }, data: { status: 'FAILED' } })
    })
  } catch (err) {
    // Best effort: the hold still ends at expiresAt.
    log.error('failed to release the seat hold of an order', { orderId, err })
  }
}

class CheckoutError extends Error {
  constructor(
    public readonly code: CheckoutErrorCode,
    public readonly status: number
  ) {
    super(code)
  }
}

/** Walks the public site never shows: a buyer cannot know they exist. */
const HIDDEN_WALK_STATUSES: ReadonlySet<string> = new Set([EventStatus.DRAFT, EventStatus.DELETED])

/**
 * Locks the walk row FOR UPDATE (so concurrent checkouts count seats one after another) and
 * returns it only if it can be bought: ACTIVE and not yet started.
 */
async function lockPurchasableWalk(tx: Prisma.TransactionClient, walkId: string, now: Date): Promise<WalkSnapshot> {
  await tx.$executeRaw`SELECT id FROM "Walk" WHERE id = ${walkId} FOR UPDATE`

  const [walk] = await tx.walk.findMany({
    where: { id: walkId },
    select: { id: true, title: true, priceKopecks: true, capacity: true, status: true, startsAt: true },
  })

  if (!walk || HIDDEN_WALK_STATUSES.has(walk.status)) {
    throw new CheckoutError(CHECKOUT_ERROR_CODE.walkNotFound, HTTP_STATUS_NOT_FOUND)
  }
  if (walk.status !== EventStatus.ACTIVE || walk.startsAt.getTime() <= now.getTime()) {
    throw new CheckoutError(CHECKOUT_ERROR_CODE.walkUnavailable, HTTP_STATUS_CONFLICT)
  }
  return walk
}

async function createPendingOrder(
  userId: string,
  walkId: string,
  quantity: number,
  hasBinoculars: boolean,
  attribution: Attribution,
): Promise<{ order: CreatedOrder; lineItems: OrderLineItem[] }> {
  const prisma = await getPrisma()
  return prisma.$transaction(async (tx) => {
    const now = new Date()
    const walk = await lockPurchasableWalk(tx, walkId, now)

    if ((await countTakenSeats(tx, walkId, now)) + quantity > walk.capacity) {
      throw new CheckoutError(CHECKOUT_ERROR_CODE.capacityExceeded, HTTP_STATUS_CONFLICT)
    }

    const totalKopecks = walk.priceKopecks * quantity
    const expiresAt = new Date(now.getTime() + PAYMENT_HOLD_MINUTES * MS_PER_MINUTE)

    const order = await tx.order.create({
      data: {
        userId,
        status: 'PENDING',
        totalKopecks,
        expiresAt,
        ...attribution,
        orderItems: {
          create: [{ walkId, quantity, unitPriceKopecks: walk.priceKopecks, hasBinoculars }],
        },
      } satisfies Prisma.OrderUncheckedCreateInput,
    })

    const lineItems: OrderLineItem[] = [
      {
        walkId,
        title: walk.title,
        quantity,
        unitPriceKopecks: walk.priceKopecks,
      },
    ]

    return { order: order as CreatedOrder, lineItems }
  })
}

async function createPendingOrderMultiType(
  userId: string,
  walkId: string,
  lineItems: { ticketTypeId: number; quantity: number }[],
  hasBinoculars: boolean,
  attribution: Attribution,
): Promise<{ order: CreatedOrder; lineItems: OrderLineItem[] }> {
  const prisma = await getPrisma()
  return prisma.$transaction(async (tx) => {
    const now = new Date()
    const walk = await lockPurchasableWalk(tx, walkId, now)

    const ticketTypes = await tx.ticketType.findMany({
      where: { id: { in: lineItems.map((li) => li.ticketTypeId) }, walkId },
    })
    if (ticketTypes.length !== lineItems.length) {
      throw new CheckoutError('INVALID_TICKET_TYPE', 400)
    }

    const totalQty = lineItems.reduce((sum, li) => sum + li.quantity, 0)
    if ((await countTakenSeats(tx, walkId, now)) + totalQty > walk.capacity) {
      throw new CheckoutError(CHECKOUT_ERROR_CODE.capacityExceeded, HTTP_STATUS_CONFLICT)
    }

    const resolvedItems = lineItems.map((li) => {
      const type = ticketTypes.find((t) => t.id === li.ticketTypeId)!
      return {
        walkId,
        quantity: li.quantity,
        unitPriceKopecks: (type.priceKopecks ?? walk.priceKopecks),
        hasBinoculars,
        ticketTypeName: type.name,
      }
    })

    const totalKopecks = resolvedItems.reduce((sum, item) => sum + item.unitPriceKopecks * item.quantity, 0)
    const expiresAt = new Date(now.getTime() + PAYMENT_HOLD_MINUTES * MS_PER_MINUTE)

    const order = await tx.order.create({
      data: {
        userId,
        status: 'PENDING',
        totalKopecks,
        expiresAt,
        ...attribution,
        orderItems: {
          create: resolvedItems,
        },
      } satisfies Prisma.OrderUncheckedCreateInput,
    })

    const orderLineItems: OrderLineItem[] = resolvedItems.map((item) => ({
      walkId,
      title: `${walk.title} – ${item.ticketTypeName}`,
      quantity: item.quantity,
      unitPriceKopecks: item.unitPriceKopecks,
    }))

    return { order: order as CreatedOrder, lineItems: orderLineItems }
  })
}

async function markAwaitingPayment(orderId: string): Promise<void> {
  const prisma = await getPrisma()
  await prisma.$transaction(async (tx) => {
    await tx.order.update({ where: { id: orderId }, data: { status: 'AWAITING_PAYMENT' } })
  })
}

/** Signed `Robokassa.StartPayment` params; in stub mode also the same-origin dev page shown in the iframe. */
function buildPayment(order: CreatedOrder, lineItems: OrderLineItem[], buyerEmail: string): CheckoutPayment {
  const params = buildStartPayment({ order, lineItems, buyerEmail })
  if (env.ROBOKASSA_MODE !== 'stub') return { mode: env.ROBOKASSA_MODE, params }
  const query = new URLSearchParams({ orderId: order.id, amount: kopecksToString(order.totalKopecks) })
  return { mode: 'stub', params, stubUrl: `${ROUTES.dev.robokassaStub(params.InvId)}?${query.toString()}` }
}

export async function POST(req: Request): Promise<NextResponse> {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: HTTP_STATUS_UNAUTHORIZED })
  }

  const rateLimited = await enforceRateLimit(userId, 'checkout')
  if (rateLimited) return rateLimited

  const parsed = await validateRequest(req, checkoutBodySchema)
  if (!parsed.success) return parsed.response

  const { walkId, quantity, lineItems: reqLineItems, hasBinoculars } = parsed.data
  // First-touch source from the bw_src cookie; a missing or broken cookie gives four nulls, never an error
  const attribution = readAttribution(req.headers.get('cookie'))

  let order: CreatedOrder
  let lineItems: OrderLineItem[]
  try {
    if (reqLineItems && reqLineItems.length > 0) {
      ;({ order, lineItems } = await createPendingOrderMultiType(userId, walkId, reqLineItems, hasBinoculars, attribution))
    } else {
      ;({ order, lineItems } = await createPendingOrder(userId, walkId, quantity!, hasBinoculars, attribution))
    }
  } catch (error) {
    if (error instanceof CheckoutError) {
      return NextResponse.json({ code: error.code }, { status: error.status })
    }
    throw error
  }

  try {
    // Built locally (no request to Robokassa); throws only on a receipt that does not add up or bad config.
    const payment = buildPayment(order, lineItems, session.user.email ?? '')
    await markAwaitingPayment(order.id)
    return NextResponse.json({ orderId: order.id, payment })
  } catch (error) {
    log.error('Robokassa create payment failed', { err: error })
    await releaseHold(order.id)
    return NextResponse.json({ code: 'PAYMENT_PROVIDER_UNAVAILABLE' }, { status: HTTP_STATUS_BAD_GATEWAY })
  }
}
