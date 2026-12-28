'use client'

import { useRef, useState, useTransition } from 'react'
import { RequestStatus, RequestType } from '@/lib/enums'
import { Modal } from '@/components/ui/modal/Modal'
import { Button } from '@/components/ui/buttons/Button'
import { StatusPicker } from './StatusPicker'
import { deleteRequest, getRequestMessage } from './_actions'
import { isPrivateType, PRIVATE_ROW_HINT, PRIVATE_SHORT_LABELS, STATUS_DISPLAY, TYPE_LABELS } from './_constants'
import styles from './requests.module.css'

export type RequestRow = {
  id: string
  name: string
  email: string
  type: RequestType
  expeditionTitle: string | null
  status: RequestStatus
  createdAt: string
}

/** Full message of the open request: the list does not load messages, the modal fetches one on open. */
type MessageState =
  | { status: 'loading' }
  | { status: 'loaded'; text: string }
  | { status: 'error' }

const LOADING_TEXT = 'Загрузка…'
const LOAD_ERROR_TEXT = 'Не удалось загрузить сообщение'

interface Props {
  requests: RequestRow[]
}

export function RequestsTable({ requests: initialRequests }: Props) {
  const [rows, setRows] = useState(initialRequests)
  const [active, setActive] = useState<RequestRow | null>(null)
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [isDeleting, startDeleting] = useTransition()
  const [message, setMessage] = useState<MessageState>({ status: 'loading' })
  // Id of the request whose message we are waiting for: answers for any other id are stale and ignored.
  const openedId = useRef<string | null>(null)

  function openRequest(r: RequestRow) {
    setActive(r)
    setMessage({ status: 'loading' })
    openedId.current = r.id
    getRequestMessage(r.id).then(
      text => { if (openedId.current === r.id) setMessage({ status: 'loaded', text }) },
      () => { if (openedId.current === r.id) setMessage({ status: 'error' }) },
    )
  }

  function closeRequest() {
    setActive(null)
    openedId.current = null
  }

  function handleDeleteClick(id: string) {
    closeRequest()
    setDeleteError(null)
    setPendingDeleteId(id)
  }

  function confirmDelete() {
    const id = pendingDeleteId
    setPendingDeleteId(null)
    if (!id) return
    setDeleteError(null)
    startDeleting(async () => {
      try {
        await deleteRequest(id)
        setRows(prev => prev.filter(r => r.id !== id))
      } catch (err) {
        setDeleteError(err instanceof Error ? err.message : 'Ошибка при удалении')
      }
    })
  }

  const pendingDeleteRow = rows.find(r => r.id === pendingDeleteId)

  return (
    <>
      {deleteError && <p className={styles.error}>{deleteError}</p>}

      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Имя</th>
              <th>Email</th>
              <th>Тип</th>
              <th>Статус</th>
              <th>Дата</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr
                key={r.id}
                className={styles.tableRow}
                onClick={e => {
                  if ((e.target as HTMLElement).closest('[data-status-picker]')) return
                  if ((e.target as HTMLElement).closest('[data-row-action]')) return
                  openRequest(r)
                }}
              >
                <td className={styles.nameCell}>{r.name}</td>
                <td className={styles.emailCell}>{r.email}</td>
                <td>
                  {isPrivateType(r.type) ? (
                    <>
                      <span>{PRIVATE_SHORT_LABELS[r.type]}</span>
                      <span className={styles.typeHint}>{PRIVATE_ROW_HINT}</span>
                    </>
                  ) : (
                    <span>{TYPE_LABELS[r.type]}</span>
                  )}
                  {r.expeditionTitle && (
                    <span className={styles.typeHint}>{r.expeditionTitle}</span>
                  )}
                </td>
                <td onClick={e => e.stopPropagation()} data-status-picker="">
                  <StatusPicker id={r.id} status={r.status} type={r.type} />
                </td>
                <td className={styles.dateCell}>{r.createdAt}</td>
                <td className={styles.actionCell} data-row-action="" onClick={e => e.stopPropagation()}>
                  <button
                    className={styles.dangerBtn}
                    onClick={() => handleDeleteClick(r.id)}
                    aria-label={`Удалить заявку от ${r.name}`}
                  >
                    Удалить
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {active && (
        <Modal
          open
          onClose={closeRequest}
          title={TYPE_LABELS[active.type]}
        >
          <div className={styles.detailGrid}>
            <div className={styles.detailRow}>
              <span className={styles.detailLabel}>Имя</span>
              <span className={styles.detailValue}>{active.name}</span>
            </div>
            <div className={styles.detailRow}>
              <span className={styles.detailLabel}>Email</span>
              <a href={`mailto:${active.email}`} className={styles.detailEmail}>{active.email}</a>
            </div>
            {active.expeditionTitle && (
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>Экспедиция</span>
                <span className={styles.detailValue}>{active.expeditionTitle}</span>
              </div>
            )}
            <div className={styles.detailRow}>
              <span className={styles.detailLabel}>Статус</span>
              <span className={[styles.badge, styles[STATUS_DISPLAY[active.status].cls as keyof typeof styles]].join(' ')}>
                {STATUS_DISPLAY[active.status].label}
              </span>
            </div>
            <div className={styles.detailRow}>
              <span className={styles.detailLabel}>Дата</span>
              <span className={styles.detailValue}>{active.createdAt}</span>
            </div>
            <div className={styles.detailMessageRow}>
              <span className={styles.detailLabel}>Сообщение</span>
              <div aria-live="polite">
                {message.status === 'loaded' && <p className={styles.detailMessage}>{message.text}</p>}
                {message.status === 'loading' && <p className={styles.detailMessageLoading}>{LOADING_TEXT}</p>}
                {message.status === 'error' && <p className={styles.error}>{LOAD_ERROR_TEXT}</p>}
              </div>
            </div>
          </div>
        </Modal>
      )}

      <Modal
        open={pendingDeleteId !== null}
        onClose={() => setPendingDeleteId(null)}
        title="Удалить заявку?"
        footer={
          <div className={styles.modalFooter}>
            <Button fullWidth variant="secondary" onClick={() => setPendingDeleteId(null)}>
              Назад
            </Button>
            <Button fullWidth variant="destructive" onClick={confirmDelete} disabled={isDeleting}>
              {isDeleting ? '…' : 'Удалить'}
            </Button>
          </div>
        }
      >
        <p className={styles.modalText}>
          {pendingDeleteRow
            ? `Заявка от «${pendingDeleteRow.name}» будет удалена без возможности восстановления.`
            : 'Заявка будет удалена без возможности восстановления.'}
        </p>
      </Modal>
    </>
  )
}
