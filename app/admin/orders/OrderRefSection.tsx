import { prisma } from '@/lib/prisma'
import { MAX_REF_MATCHES } from '@/lib/admin/orderLookup'
import { OrderMatchesTable } from './OrderMatchesTable'
import s from '../walks/walks.module.css'

const NOT_FOUND_TEXT = 'Заказ не найден'

/** Orders whose id ends with the 4 hex chars of a BW code, newest first (one extra to detect «more»). */
const findByReference = (suffix: string) =>
  prisma.order.findMany({
    where: { id: { endsWith: suffix } },
    orderBy: { createdAt: 'desc' },
    take: MAX_REF_MATCHES + 1,
    select: {
      id: true,
      createdAt: true,
      status: true,
      expiresAt: true,
      totalKopecks: true,
      user: { select: { email: true } },
    },
  })

export type RefMatch = Awaited<ReturnType<typeof findByReference>>[number]

/** Search result for a BW-XXXX code — streamed in its own Suspense, keyed by the query. */
export const OrderRefSection = async ({ suffix }: { suffix: string }) => {
  const matches = await findByReference(suffix)
  return matches.length === 0
    ? <p className={s.empty}>{NOT_FOUND_TEXT}</p>
    : <OrderMatchesTable matches={matches} />
}
