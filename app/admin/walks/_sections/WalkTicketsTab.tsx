'use client'

import { useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { getWalkPurchases, exportWalkParticipants, type WalkPurchaseRow } from '@/app/admin/walks/_actions'
import { labelForState, type PurchaseState } from '@/lib/admin/purchaseState'
import { PAYMENT_ISSUE_HELP_ID } from '@/lib/admin/manualAnchors'
import { ROUTES } from '@/utils/routes'
import ticketStyles from './walk-tickets-tab.module.css'

const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

type Filter = 'all' | PurchaseState

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all',    label: 'Все' },
  { value: 'paid',   label: 'Оплачены' },
  { value: 'held',   label: 'Бронь' },
  { value: 'failed', label: 'Неудачные' },
]

function formatDate(iso: string, timeZone: string) {
  return new Date(iso).toLocaleString('ru-RU', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
    timeZone,
  })
}

function formatPrice(kopecks: number) {
  if (kopecks === 0) return 'Бесплатно'
  return `${(kopecks / 100).toLocaleString('ru-RU')} ₽`
}

const orderHref = (orderId: string) => `${ROUTES.admin.orders}/${orderId}`

/** Tickets for paid and held purchases (they take seats), purchases for failed ones (they don't). */
function summarize(rows: WalkPurchaseRow[], capacity: number) {
  const tickets = (state: PurchaseState) =>
    rows.filter(r => r.state === state).reduce((sum, r) => sum + r.quantity, 0)
  const paid = tickets('paid')
  const held = tickets('held')
  return {
    paid,
    held,
    free: Math.max(0, capacity - paid - held),
    failed: rows.filter(r => r.state === 'failed').length,
  }
}

interface Props {
  walkId: string
}

export function WalkTicketsTab({ walkId }: Props) {
  const [data, setData] = useState<{ capacity: number; rows: WalkPurchaseRow[] } | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [error, setError] = useState<string | null>(null)
  const [loading, startLoad] = useTransition()
  const [exporting, startExport] = useTransition()
  const userTz = Intl.DateTimeFormat().resolvedOptions().timeZone

  useEffect(() => {
    startLoad(async () => {
      try {
        setData(await getWalkPurchases(walkId))
        setError(null)
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Ошибка загрузки')
      }
    })
  }, [walkId])

  function handleExport() {
    startExport(async () => {
      try {
        const { b64, filename } = await exportWalkParticipants(walkId, userTz)
        const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0))
        const blob = new Blob([bytes], { type: MIME })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = filename
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        URL.revokeObjectURL(url)
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Ошибка экспорта')
      }
    })
  }

  if (loading || data === null) {
    return (
      <div className={ticketStyles.state}>
        {error ? (
          <span className={ticketStyles.stateError}>{error}</span>
        ) : (
          <span className={ticketStyles.stateMuted}>Загрузка…</span>
        )}
      </div>
    )
  }

  const { capacity, rows } = data

  if (rows.length === 0) {
    return (
      <div className={ticketStyles.state}>
        <span className={ticketStyles.stateMuted}>Покупок пока нет</span>
      </div>
    )
  }

  const totals = summarize(rows, capacity)
  const count = (value: Filter) => (value === 'all' ? rows.length : rows.filter(r => r.state === value).length)
  const visible = filter === 'all' ? rows : rows.filter(r => r.state === filter)

  return (
    <div className={ticketStyles.root}>
      <div className={ticketStyles.header}>
        <p className={ticketStyles.summary} data-testid="purchases-summary">
          Мест: <strong>{capacity}</strong>
          {' · '}Оплачено: <strong>{totals.paid}</strong>
          {' · '}В брони: <strong>{totals.held}</strong>
          {' · '}Свободно: <strong>{totals.free}</strong>
          {' · '}Неудачных покупок: <strong>{totals.failed}</strong>
          {' · '}<span className={ticketStyles.tz}>Часовой пояс: {userTz}</span>
        </p>
        <button
          type="button"
          className={ticketStyles.exportBtn}
          onClick={handleExport}
          disabled={exporting}
        >
          {exporting ? 'Загрузка…' : 'Скачать Excel'}
        </button>
      </div>

      <div className={ticketStyles.filters}>
        {FILTERS.map(f => (
          <button
            key={f.value}
            type="button"
            className={ticketStyles.filterChip}
            aria-pressed={filter === f.value}
            onClick={() => setFilter(f.value)}
          >
            {f.label} ({count(f.value)})
          </button>
        ))}
      </div>

      {rows.some(r => r.needsCheck) && (
        <p className={ticketStyles.helpNote}>
          <Link href={`${ROUTES.admin.help}#${PAYMENT_ISSUE_HELP_ID}`} className={ticketStyles.email}>
            Что значит «Требует проверки»?
          </Link>
        </p>
      )}

      {error && <p className={ticketStyles.stateError}>{error}</p>}

      {visible.length === 0 ? (
        <p className={ticketStyles.stateMuted}>Нет покупок с таким статусом</p>
      ) : (
        <div className={ticketStyles.tableWrap}>
          <table className={ticketStyles.table}>
            <thead>
              <tr>
                <th className={ticketStyles.th}>Покупатель</th>
                <th className={ticketStyles.th}>Email</th>
                <th className={ticketStyles.th}>Статус</th>
                <th className={ticketStyles.th}>Тип билета</th>
                <th className={ticketStyles.th}>Билетов</th>
                <th className={ticketStyles.th}>Сумма</th>
                <th className={ticketStyles.th}>Дата</th>
                <th className={ticketStyles.th}>Бинокль</th>
                <th className={ticketStyles.th}><span className={ticketStyles.visuallyHidden}>Заказ</span></th>
              </tr>
            </thead>
            <tbody>
              {visible.map(r => (
                <tr key={r.orderId} className={ticketStyles.tr}>
                  <td className={ticketStyles.td}>{r.buyerName}</td>
                  <td className={ticketStyles.td}>
                    <a href={`mailto:${r.buyerEmail}`} className={ticketStyles.email}>{r.buyerEmail}</a>
                  </td>
                  <td className={ticketStyles.td}>
                    <span className={ticketStyles.statusCell}>
                      <span className={[ticketStyles.statusBadge, ticketStyles[`state_${r.state}`]].join(' ')}>
                        {labelForState(r.state, r.orderStatus, new Date(r.expiresAt), userTz)}
                      </span>
                      {r.needsCheck && (
                        <Link href={orderHref(r.orderId)} className={ticketStyles.needsCheck}>
                          Требует проверки
                        </Link>
                      )}
                    </span>
                  </td>
                  <td className={ticketStyles.td}>{r.ticketTypeName ?? '—'}</td>
                  <td className={ticketStyles.td}>{r.quantity}</td>
                  <td className={ticketStyles.td}>{formatPrice(r.amountKopecks)}</td>
                  <td className={ticketStyles.td}>{formatDate(r.paidAt ?? r.createdAt, userTz)}</td>
                  <td className={ticketStyles.td}>
                    {r.hasBinoculars == null ? '—' : r.hasBinoculars ? 'Да' : 'Нет'}
                  </td>
                  <td className={ticketStyles.td}>
                    <Link href={orderHref(r.orderId)} className={ticketStyles.email}>Заказ</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
