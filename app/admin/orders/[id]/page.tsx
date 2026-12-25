import Link from 'next/link'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { resolveChannel } from '@/lib/attribution/channels'
import { isOrderId } from '@/lib/admin/orderLookup'
import { isPaymentIssueOpen } from '@/lib/admin/paymentIssue'
import { ResolveIssueForm } from './ResolveIssueForm'
import { effectiveOrderStatus, formatTicketLine } from '@/lib/admin/userPurchases'
import { ORDER_STATUS_LABELS } from '@/lib/orderStatus'
import { formatKopecksShort } from '@/utils/formatMoney'
import { makeSupportReference } from '@/utils/supportReference'
import { ROUTES } from '@/utils/routes'
import { LocalDateTime } from '../../users/LocalDateTime'
import s from '../../walks/walks.module.css'
import users from '../../users/users.module.css'
import styles from '../orders.module.css'
import { orderWalks } from '@/lib/admin/paymentIssueText'
import { PaymentIssueText } from './PaymentIssueText'

const NO_VALUE = '—'
// The resolver's account was deleted (FK set to null)
const RESOLVER_FALLBACK_NAME = 'администратор'

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className={users.infoField}>
    <dt className={s.filterLabel}>{label}</dt>
    <dd className={users.infoValue}>{children}</dd>
  </div>
)

export default async function AdminOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!isOrderId(id)) notFound()

  const order = await prisma.order.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      totalKopecks: true,
      createdAt: true,
      paidAt: true,
      expiresAt: true,
      paymentInvId: true,
      robokassaOpKey: true,
      paymentIssue: true,
      paymentIssueResolvedAt: true,
      paymentIssueResolution: true,
      source: true,
      medium: true,
      campaign: true,
      referrerHost: true,
      paymentIssueResolvedBy: { select: { name: true } },
      _count: { select: { tickets: true } },
      orderItems: {
        select: {
          quantity: true,
          unitPriceKopecks: true,
          hasBinoculars: true,
          ticketTypeName: true,
          walk: { select: { id: true, title: true, startsAt: true } },
        },
      },
      user: { select: { id: true, name: true, email: true, role: true, deletedAt: true } },
    },
  })
  if (!order) notFound()

  const status = effectiveOrderStatus(order.status, order.expiresAt, new Date())
  const buyer = order.user
  const buyerName = buyer.name || buyer.email
  // /admin/users/[id] only opens active USER accounts
  const buyerHasPage = buyer.role === 'USER' && buyer.deletedAt == null
  // The recorded marks behind the channel name, rendered as plain text
  const sourceDetails = [
    order.source && `utm_source: ${order.source}`,
    order.medium && `utm_medium: ${order.medium}`,
    order.campaign && `utm_campaign: ${order.campaign}`,
    order.referrerHost && `сайт: ${order.referrerHost}`,
  ].filter(Boolean).join(', ')

  return (
    <div className={s.page}>
      <Link href={ROUTES.admin.orders} className={users.backLink}>← Покупки</Link>

      <h1 className={s.title}>Заказ</h1>

      {order.paymentIssue && isPaymentIssueOpen(order) && (
        <section className={styles.issue}>
          <p className={styles.issueTitle}>Требует проверки</p>
          <PaymentIssueText issue={order.paymentIssue} walks={orderWalks(order.orderItems)} withHelp />
          <ResolveIssueForm orderId={order.id} />
        </section>
      )}

      {order.paymentIssue && order.paymentIssueResolvedAt && (
        <section className={styles.resolved}>
          <p className={styles.resolvedTitle}>Проблема решена</p>
          <PaymentIssueText issue={order.paymentIssue} walks={orderWalks(order.orderItems)} />
          <p className={styles.resolvedNote}>
            Решено <LocalDateTime iso={order.paymentIssueResolvedAt.toISOString()} /> —{' '}
            {order.paymentIssueResolvedBy?.name || RESOLVER_FALLBACK_NAME}: {order.paymentIssueResolution}
          </p>
        </section>
      )}

      <dl className={users.infoCard}>
        <Field label="Номер"><span className={styles.idValue}>{order.id}</span></Field>
        <Field label="Код обращения">{makeSupportReference(order.id)}</Field>
        <Field label="Статус">
          <span className={`${s.badge} ${users[`order${status}`]}`}>{ORDER_STATUS_LABELS[status]}</span>
        </Field>
        <Field label="Сумма">{formatKopecksShort(order.totalKopecks)}</Field>
        <Field label="Создан"><LocalDateTime iso={order.createdAt.toISOString()} /></Field>
        <Field label="Оплачен">{order.paidAt ? <LocalDateTime iso={order.paidAt.toISOString()} /> : NO_VALUE}</Field>
        <Field label="Оплатить до"><LocalDateTime iso={order.expiresAt.toISOString()} /></Field>
        <Field label="Счёт Robokassa">
          <span className={styles.idValue}>{order.paymentInvId.toString()}</span>
        </Field>
        <Field label="OpKey Robokassa">
          <span className={styles.idValue}>{order.robokassaOpKey ?? NO_VALUE}</span>
        </Field>
        <Field label="Билетов">{order._count.tickets}</Field>
        <Field label="Источник">
          {resolveChannel(order)}
          {sourceDetails && ` (${sourceDetails})`}
        </Field>
      </dl>

      <h2 className={users.sectionTitle}>Покупатель</h2>

      <dl className={users.infoCard}>
        <Field label="Покупатель">
          {buyerHasPage
            ? <Link href={`${ROUTES.admin.users}/${buyer.id}`} className={s.nameLink}>{buyerName}</Link>
            : <>{buyerName}{buyer.deletedAt && ' (удалён)'}</>}
        </Field>
        <Field label="Email">{buyer.email}</Field>
      </dl>

      <h2 className={users.sectionTitle}>Билеты в заказе</h2>

      <div className={s.tableWrapper}>
        <table className={s.table}>
          <thead>
            <tr>
              <th>Прогулка</th>
              <th>Дата</th>
              <th>Билеты</th>
            </tr>
          </thead>
          <tbody>
            {order.orderItems.map((item, i) => (
              <tr key={i}>
                <td>
                  <Link href={`${ROUTES.admin.walks}/${item.walk.id}`} className={s.nameLink}>{item.walk.title}</Link>
                </td>
                <td><LocalDateTime iso={item.walk.startsAt.toISOString()} /></td>
                <td>{formatTicketLine(item)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
