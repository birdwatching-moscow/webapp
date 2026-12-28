import { readFile } from 'node:fs/promises'
import { connectLocalDb, isMain, loadLocalEnv, runMain } from './lib/cli'
import { USERS_FILE } from './lib/paths'
import type { SeedResult } from './seed'

/** Order statuses that keep a seat (the same set checkout counts as taken). */
const HOLDING_STATUSES = ['PENDING', 'AWAITING_PAYMENT']

export type HeldOrder = { userId: string; status: string; quantity: number }

type CheckoutState = {
  /** min(buyers, seats): every winner buys one ticket */
  expectedWinners: number
  capacity: number
  orders: HeldOrder[]
  ticketCount: number
}

/** Whether the DB after a checkout rush shows exactly the expected winners and no overselling. */
export function evaluateCheckout({ expectedWinners, capacity, orders, ticketCount }: CheckoutState) {
  const held = orders.filter(o => HOLDING_STATUSES.includes(o.status))
  const heldSeats = held.reduce((sum, o) => sum + o.quantity, 0)
  const reasons: string[] = []

  if (held.length !== expectedWinners) reasons.push(`expected ${expectedWinners} held orders, got ${held.length}`)
  if (heldSeats !== expectedWinners) reasons.push(`expected ${expectedWinners} held seats, got ${heldSeats}`)
  if (heldSeats > capacity) reasons.push(`held seats ${heldSeats} exceed capacity ${capacity}`)
  if (ticketCount !== 0) reasons.push(`expected 0 tickets, got ${ticketCount}`)

  const perUser = new Map<string, number>()
  for (const o of held) perUser.set(o.userId, (perUser.get(o.userId) ?? 0) + 1)
  for (const [userId, count] of perUser) {
    if (count > 1) reasons.push(`user ${userId} holds ${count} orders`)
  }

  return { pass: reasons.length === 0, reasons }
}

async function main(): Promise<void> {
  loadLocalEnv()
  const run = JSON.parse(await readFile(USERS_FILE, 'utf8')) as SeedResult
  const prisma = await connectLocalDb()
  try {
    const walk = await prisma.walk.findUnique({
      where: { slug: run.walkSlug },
      select: {
        capacity: true,
        _count: { select: { tickets: true } },
        orderItems: { select: { quantity: true, order: { select: { userId: true, status: true } } } },
      },
    })
    if (!walk) throw new Error(`walk ${run.walkSlug} not found: run pnpm perf:seed first`)

    const result = evaluateCheckout({
      expectedWinners: Math.min(run.buyers, run.seats),
      capacity: walk.capacity,
      orders: walk.orderItems.map(i => ({ userId: i.order.userId, status: i.order.status, quantity: i.quantity })),
      ticketCount: walk._count.tickets,
    })

    if (!result.pass) throw new Error(`verify-checkout FAIL\n  - ${result.reasons.join('\n  - ')}`)
    console.log(`✔ verify-checkout PASS: ${Math.min(run.buyers, run.seats)} seats held of ${walk.capacity}, no tickets, one order per buyer`)
  } finally {
    await prisma.$disconnect()
  }
}

if (isMain(import.meta.url)) runMain(main)
