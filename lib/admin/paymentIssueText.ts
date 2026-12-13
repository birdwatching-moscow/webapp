import { formatKopecksShort } from '@/utils/formatMoney'

/**
 * Order.paymentIssue is written in English by lib/payments/applyPaymentResult.ts, and log alerts match on it,
 * so it stays as stored. Admins don't read English: everything shown to them goes through here.
 */

export type IssueWalk = { id: string; title: string }
export type IssuePart = { text: string; walk?: IssueWalk }

/** Several oversold walks are joined with «; » in one issue. */
const PART_SEPARATOR = '; '
const OVERSOLD = /^Oversold: walk (\S+) has (\d+) paid tickets for capacity (\d+)$/
const AMOUNT_MISMATCH = /^Amount mismatch: expected (\d+) kopecks, received (\d+) kopecks$/
const UNKNOWN_WALK = '(не найдена)'

function describePart(part: string, walks: readonly IssueWalk[]): IssuePart {
  const oversold = OVERSOLD.exec(part)
  if (oversold) {
    const [, walkId, paid, capacity] = oversold
    const walk = walks.find(w => w.id === walkId)
    const where = walk ? `«${walk.title}»` : UNKNOWN_WALK
    return {
      text: `Мест продано больше, чем есть: на прогулке ${where} оплаченных билетов — ${paid}, а мест — ${capacity}.`,
      ...(walk ? { walk: { id: walk.id, title: walk.title } } : {}),
    }
  }

  const mismatch = AMOUNT_MISMATCH.exec(part)
  if (mismatch) {
    const [, expected, received] = mismatch
    return {
      text: `Сумма оплаты не совпала с суммой заказа: ожидалось ${formatKopecksShort(Number(expected))}, пришло ${formatKopecksShort(Number(received))}.`,
    }
  }

  // A format this file doesn't know: say so in Russian, and keep the raw text for the developers
  return { text: `Проблема с оплатой, которую сайт не смог расшифровать. Передайте разработчикам текст: «${part}».` }
}

/**
 * The issue as Russian sentences, one per problem.
 * @param walks the order's walks: an oversold issue names one of them by id
 */
export function paymentIssueParts(issue: string, walks: readonly IssueWalk[]): IssuePart[] {
  return issue.split(PART_SEPARATOR).map(part => describePart(part.trim(), walks))
}

export function describePaymentIssue(issue: string, walks: readonly IssueWalk[]): string {
  return paymentIssueParts(issue, walks).map(p => p.text).join(' ')
}

/** Distinct walks of an order's items, in the shape the issue text needs. */
export function orderWalks(items: readonly { walk: IssueWalk }[]): IssueWalk[] {
  const seen = new Map<string, IssueWalk>()
  for (const { walk } of items) if (!seen.has(walk.id)) seen.set(walk.id, { id: walk.id, title: walk.title })
  return [...seen.values()]
}
