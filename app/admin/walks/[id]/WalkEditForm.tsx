'use client'

import { useState, useEffect, useTransition, useId } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Button } from '@/components/ui/buttons/Button'
import { Modal } from '@/components/ui/modal/Modal'
import { updateWalkFull, publishWalk, cancelWalk, deleteWalk, reactivateWalk } from '@/app/admin/walks/_actions'
import { CopyWalkButton } from './CopyWalkButton'
import { ROUTES } from '@/utils/routes'
import { formatTicketDateTime } from '@/utils/formatWalkDate'
import type { Guide, TicketTypeRow } from '@/app/admin/walks/_sections/types'
import { makeKey } from '@/app/admin/walks/_sections/types'
import { WalkSectionMain } from '@/app/admin/walks/_sections/WalkSectionMain'
import { WalkSectionDateTime } from '@/app/admin/walks/_sections/WalkSectionDateTime'
import { WalkSectionGuides } from '@/app/admin/walks/_sections/WalkSectionGuides'
import { WalkSectionCover } from '@/app/admin/walks/_sections/WalkSectionCover'
import { WalkSectionTickets } from '@/app/admin/walks/_sections/WalkSectionTickets'
import { WalkEmailTab } from '@/app/admin/walks/_sections/WalkEmailTab'
import { WalkTicketInfoTab } from '@/app/admin/walks/_sections/WalkTicketInfoTab'
import { WalkTicketsTab } from '@/app/admin/walks/_sections/WalkTicketsTab'
import styles from './walk-edit.module.css'
import { EventStatus } from '@/lib/enums'

type WalkData = {
  id: string
  title: string
  subtitle: string | null
  description: string
  startsAt: string
  endsAt: string
  location: string
  coverPhotoUrl: string
  coverPhotoCredit: string | null
  guideId: number
  status: string
  purchaseEmailSubject: string | null
  purchaseEmailBody: string | null
  emailSubject: string | null
  emailBody: string | null
  reminderDaysBefore: number | null
  ticketDateTime: string | null
  meetingPoint: string | null
  directions: string | null
  accompaniment: string | null
  importantInfo: string | null
  ticketTypes: { name: string; priceKopecks: number | null; capacity: number; description: string | null }[]
}

interface Props {
  walk: WalkData
  guides: Guide[]
}

const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Черновик',
  ACTIVE: 'Активна',
  CANCELLED: 'Отменена',
  PAST: 'Завершена',
}

function statusBadgeClass(status: string) {
  if (status === EventStatus.DRAFT)     return styles.badgeDRAFT
  if (status === EventStatus.ACTIVE)    return styles.badgeACTIVE
  if (status === EventStatus.CANCELLED) return styles.badgeCANCELLED
  return styles.badgePAST
}

function initialTickets(types: WalkData['ticketTypes']): TicketTypeRow[] {
  if (types.length === 0) return [{ key: makeKey(), name: 'Стандартный', priceRub: '', capacity: '', description: '' }]
  return types.map(t => ({
    key: makeKey(),
    name: t.name,
    priceRub: t.priceKopecks != null ? String(t.priceKopecks / 100) : '',
    capacity: String(t.capacity),
    description: t.description ?? '',
  }))
}

export function WalkEditForm({ walk, guides }: Props) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const isEditable = walk.status === EventStatus.ACTIVE || walk.status === EventStatus.DRAFT

  const [title, setTitle]       = useState(walk.title)
  const [subtitle, setSubtitle] = useState(walk.subtitle ?? '')
  const [description, setDescription] = useState(walk.description)
  const [startsAt, setStartsAt] = useState(walk.startsAt)
  const [endsAt, setEndsAt]     = useState(walk.endsAt)
  const [location, setLocation] = useState(walk.location)
  const [coverUrl, setCoverUrl]         = useState(walk.coverPhotoUrl)
  const [coverCredit, setCoverCredit]   = useState(walk.coverPhotoCredit ?? '')
  const [guideId, setGuideId]           = useState(String(walk.guideId))
  const [tickets, setTickets]           = useState<TicketTypeRow[]>(() => initialTickets(walk.ticketTypes))
  const [purchaseEmailSubject, setPurchaseEmailSubject] = useState(walk.purchaseEmailSubject ?? '')
  const [purchaseEmailBody, setPurchaseEmailBody]       = useState(walk.purchaseEmailBody ?? '')
  const [emailSubject, setEmailSubject] = useState(walk.emailSubject ?? '')
  const [emailBody, setEmailBody]       = useState(walk.emailBody ?? '')
  const [reminderDaysBefore, setReminderDaysBefore] = useState(walk.reminderDaysBefore ?? 1)
  const [ticketDateTime, setTicketDateTime] = useState(() => {
    if (walk.ticketDateTime) return walk.ticketDateTime
    if (!walk.startsAt) return ''
    return formatTicketDateTime(new Date(walk.startsAt), walk.endsAt ? new Date(walk.endsAt) : null)
  })
  const [meetingPoint, setMeetingPoint] = useState(walk.meetingPoint ?? '')
  const [directions, setDirections]     = useState(walk.directions ?? '')
  const [accompaniment, setAccompaniment] = useState(walk.accompaniment ?? '')
  const [importantInfo, setImportantInfo] = useState(walk.importantInfo ?? '')
  const [formTab, setFormTab]           = useState<'walk' | 'email' | 'info' | 'tickets'>('walk')

  const [isDirty, setIsDirty]       = useState(false)
  const [publishSuccess, setPublishSuccess] = useState(false)
  const [error, setError]           = useState<string | null>(null)
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false)
  const [showDangerConfirm, setShowDangerConfirm] = useState<'cancel' | 'delete' | null>(null)
  const [saving, startSave]         = useTransition()
  const [publishing, startPublish]  = useTransition()
  const [danger, startDanger]       = useTransition()
  const [reactivating, startReactivate] = useTransition()

  const titleId = useId()
  const requireAll = walk.status === EventStatus.ACTIVE

  function showError(msg: string) {
    setError(msg)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function markDirty() { setIsDirty(true) }

  function getPublishErrors(): string[] {
    const errors: string[] = []
    if (!subtitle.trim()) errors.push('Подзаголовок')
    if (!description.trim()) errors.push('Описание')
    if (!startsAt) errors.push('Дата начала')
    if (!endsAt) errors.push('Дата окончания')
    if (!location.trim()) errors.push('Локация')
    if (!guideId) errors.push('Гид')
    if (!coverUrl.trim()) errors.push('URL фото')
    if (!tickets.some(t => t.name.trim() !== '' && t.priceRub !== '' && t.capacity !== '')) errors.push('хотя бы один билет с названием, ценой и количеством')

    if (!purchaseEmailSubject.trim()) errors.push('Тема письма при покупке')
    if (!purchaseEmailBody.trim()) errors.push('Текст письма при покупке')
    if (!ticketDateTime.trim()) errors.push('Дата и время (информация в билете)')
    if (!meetingPoint.trim()) errors.push('Место встречи')
    if (!directions.trim()) errors.push('Как добраться')
    if (!accompaniment.trim()) errors.push('Сопровождение')
    if (!importantInfo.trim()) errors.push('Важная информация')
    return errors
  }

  useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (isDirty) { e.preventDefault(); e.returnValue = '' }
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [isDirty])

  function walksListHref() {
    const from = searchParams.get('from')
    if (from === 'draft') return `${ROUTES.admin.walks}?tab=draft`
    if (from === 'all')   return `${ROUTES.admin.walks}?tab=all`
    if (from != null)     return ROUTES.admin.walks
    if (walk.status === EventStatus.DRAFT)  return `${ROUTES.admin.walks}?tab=draft`
    if (walk.status === EventStatus.ACTIVE) return ROUTES.admin.walks
    return `${ROUTES.admin.walks}?tab=all`
  }

  function handleBack() {
    if (isDirty) { setShowLeaveConfirm(true); return }
    router.push(walksListHref())
  }

  function confirmLeave() {
    setShowLeaveConfirm(false)
    router.push(walksListHref())
  }

  function buildPayload() {
    return {
      title: title.trim(),
      subtitle: subtitle.trim() || undefined,
      description: description.trim(),
      startsAt,
      endsAt: endsAt || undefined,
      location: location.trim(),
      coverPhotoUrl: coverUrl.trim(),
      coverPhotoCredit: coverCredit.trim() || undefined,
      guideId: Number(guideId),
      purchaseEmailSubject: purchaseEmailSubject.trim() || undefined,
      purchaseEmailBody: purchaseEmailBody.trim() || undefined,
      emailSubject: emailSubject.trim() || undefined,
      emailBody: emailBody.trim() || undefined,
      reminderDaysBefore,
      ticketDateTime: ticketDateTime.trim() || undefined,
      meetingPoint: meetingPoint.trim() || undefined,
      directions: directions.trim() || undefined,
      accompaniment: accompaniment.trim() || undefined,
      importantInfo: importantInfo.trim() || undefined,
      ticketTypes: tickets.map(t => ({
        name: t.name.trim() || 'Без названия',
        priceKopecks: t.priceRub !== '' ? Math.round(parseFloat(t.priceRub) * 100) : null,
        capacity: parseInt(t.capacity, 10) || 0,
        description: t.description.trim() || null,
      })),
    }
  }

  function getEmailPairErrors(): string[] {
    const errors: string[] = []
    if (purchaseEmailSubject.trim() && !purchaseEmailBody.trim()) errors.push('Заполните текст письма при покупке')
    if (!purchaseEmailSubject.trim() && purchaseEmailBody.trim()) errors.push('Заполните тему письма при покупке')
    if (emailSubject.trim() && !emailBody.trim()) errors.push('Заполните текст письма-напоминания')
    if (!emailSubject.trim() && emailBody.trim()) errors.push('Заполните тему письма-напоминания')
    return errors
  }

  function handleSave() {
    setError(null)
    if (startsAt && endsAt && endsAt <= startsAt) { showError('Дата окончания не может быть раньше даты начала'); setFormTab('walk'); return }
    const emailErrors = getEmailPairErrors()
    if (emailErrors.length > 0) { showError(emailErrors[0]); setFormTab('email'); return }
    if (walk.status === EventStatus.ACTIVE) {
      const errors = getPublishErrors()
      if (errors.length > 0) {
        showError(`Не заполнены обязательные поля: ${errors.join(', ')}`)
        return
      }
    } else {
      if (!title.trim()) { showError('Название обязательно'); return }
    }
    startSave(async () => {
      try {
        await updateWalkFull(walk.id, buildPayload())
        setIsDirty(false)
        router.push(walksListHref())
      } catch (e) {
        showError(e instanceof Error ? e.message : 'Ошибка при сохранении')
      }
    })
  }

  function handlePublish() {
    setError(null)
    if (!title.trim()) { showError('Название обязательно'); return }
    if (startsAt && endsAt && endsAt <= startsAt) { showError('Дата окончания не может быть раньше даты начала'); setFormTab('walk'); return }
    const emailErrors = getEmailPairErrors()
    if (emailErrors.length > 0) { showError(emailErrors[0]); setFormTab('email'); return }
    const errors = getPublishErrors()
    if (errors.length > 0) {
      showError(`Нельзя опубликовать: не заполнены — ${errors.join(', ')}`)
      return
    }
    startPublish(async () => {
      try {
        await publishWalk(walk.id)
        setPublishSuccess(true)
        router.refresh()
      } catch (e) {
        showError('Прогулка не опубликована: ' + (e instanceof Error ? e.message : 'неизвестная ошибка'))
      }
    })
  }

  function confirmDanger() {
    const action = showDangerConfirm
    setShowDangerConfirm(null)
    startDanger(async () => {
      try {
        if (action === 'cancel') await cancelWalk(walk.id)
        else await deleteWalk(walk.id)
        router.push(ROUTES.admin.walks)
      } catch (e) {
        showError(e instanceof Error ? e.message : 'Ошибка')
      }
    })
  }

  function handleReactivate() {
    setError(null)
    startReactivate(async () => {
      try {
        await reactivateWalk(walk.id)
        router.refresh()
      } catch (e) {
        showError(e instanceof Error ? e.message : 'Ошибка')
      }
    })
  }

  const canReactivate  = walk.status === EventStatus.CANCELLED && new Date(walk.startsAt) > new Date()
  const publishErrors  = walk.status === EventStatus.DRAFT ? getPublishErrors() : []
  const canPublish     = !isDirty && publishErrors.length === 0

  return (
    <div className={styles.page}>

      <div className={styles.topBar}>
        <button type="button" className={styles.backBtn} onClick={handleBack}>
          ← Прогулки
        </button>
        <div className={styles.topBarRight}>
          <span className={[styles.badge, statusBadgeClass(walk.status)].join(' ')}>
            {STATUS_LABELS[walk.status] ?? walk.status}
          </span>
          {isDirty && <span className={styles.dirtyHint}>Несохранённые изменения</span>}
          <div className={styles.tooltipWrap} data-tooltip="Копируются только сохранённые данные">
            <CopyWalkButton walkId={walk.id} disabled={saving} onError={setError} onSuccess={() => router.push(`${ROUTES.admin.walks}?tab=draft`)} />
          </div>
          {walk.status === EventStatus.DRAFT && (
            <div
              className={!canPublish ? styles.tooltipWrap : undefined}
              data-tooltip={!canPublish ? 'Заполните и сохраните все поля для публикации' : undefined}
            >
              <Button
                size="sm"
                onClick={handlePublish}
                disabled={publishing || !canPublish}
              >
                {publishing ? 'Публикация…' : 'Опубликовать'}
              </Button>
            </div>
          )}
        </div>
      </div>

      {publishSuccess && (
        <div className={styles.readonlyBanner} style={{ color: 'var(--color-success, #1f7a3b)', borderColor: 'var(--color-success, #1f7a3b)' }}>
          Прогулка успешно опубликована
        </div>
      )}

      {!isEditable && (
        <div className={styles.readonlyBanner}>
          Эта прогулка доступна только для просмотра — редактирование возможно только в статусах «Черновик» и «Активна».
        </div>
      )}

      {canReactivate && (
        <div className={styles.formActions}>
          <Button fullWidth onClick={handleReactivate} disabled={reactivating}>
            {reactivating ? 'Возвращаем…' : 'Вернуть в активные'}
          </Button>
        </div>
      )}

      {error && (
        <div className={styles.readonlyBanner} style={{ color: 'var(--color-error)', borderColor: 'var(--color-error)' }}>
          {error}
        </div>
      )}

      <nav className={styles.formTabs}>
        <button
          type="button"
          className={[styles.formTab, formTab === 'walk' ? styles.formTabActive : ''].filter(Boolean).join(' ')}
          onClick={() => setFormTab('walk')}
        >
          Описание прогулки
        </button>
        <button
          type="button"
          className={[styles.formTab, formTab === 'email' ? styles.formTabActive : ''].filter(Boolean).join(' ')}
          onClick={() => setFormTab('email')}
        >
          Письма
        </button>
        <button
          type="button"
          className={[styles.formTab, formTab === 'info' ? styles.formTabActive : ''].filter(Boolean).join(' ')}
          onClick={() => setFormTab('info')}
        >
          Информация в билете
        </button>
        {walk.status !== EventStatus.DRAFT && (
          <button
            type="button"
            className={[styles.formTab, formTab === 'tickets' ? styles.formTabActive : ''].filter(Boolean).join(' ')}
            onClick={() => setFormTab('tickets')}
          >
            Проданные билеты
          </button>
        )}
      </nav>

      {formTab === 'walk' && (
        <div className={styles.sections}>
          <WalkSectionMain
            titleId={titleId}
            title={title} subtitle={subtitle} description={description}
            onTitle={v => { setTitle(v); markDirty() }}
            onSubtitle={v => { setSubtitle(v); markDirty() }}
            onDescription={v => { setDescription(v); markDirty() }}
            disabled={!isEditable}
            requireAll={requireAll}
          />
          <WalkSectionDateTime
            startsAt={startsAt} endsAt={endsAt} location={location}
            onStartsAt={v => { setStartsAt(v); markDirty() }}
            onEndsAt={v => { setEndsAt(v); markDirty() }}
            onLocation={v => { setLocation(v); markDirty() }}
            disabled={!isEditable}
            requireAll={requireAll}
          />
          <WalkSectionGuides
            guides={guides} guideId={guideId}
            onGuideId={v => { setGuideId(v); markDirty() }}
            disabled={!isEditable}
            requireAll={requireAll}
          />
          <WalkSectionCover
            coverUrl={coverUrl}
            onCoverUrl={v => { setCoverUrl(v); markDirty() }}
            coverCredit={coverCredit}
            onCoverCredit={v => { setCoverCredit(v); markDirty() }}
            disabled={!isEditable}
            requireAll={requireAll}
          />
          <WalkSectionTickets
            tickets={tickets}
            onChange={t => { setTickets(t); markDirty() }}
            disabled={!isEditable}
            requireAll={requireAll}
          />
        </div>
      )}

      {formTab === 'info' && (
        <WalkTicketInfoTab
          ticketDateTime={ticketDateTime}
          meetingPoint={meetingPoint}
          directions={directions}
          accompaniment={accompaniment}
          importantInfo={importantInfo}
          onTicketDateTime={v => { setTicketDateTime(v); markDirty() }}
          onMeetingPoint={v => { setMeetingPoint(v); markDirty() }}
          onDirections={v => { setDirections(v); markDirty() }}
          onAccompaniment={v => { setAccompaniment(v); markDirty() }}
          onImportantInfo={v => { setImportantInfo(v); markDirty() }}
          disabled={!isEditable}
          requireAll={requireAll}
        />
      )}

      {formTab === 'tickets' && walk.status !== EventStatus.DRAFT && (
        <WalkTicketsTab walkId={walk.id} />
      )}

      {formTab === 'email' && (
        <WalkEmailTab
          purchaseEmailSubject={purchaseEmailSubject}
          purchaseEmailBody={purchaseEmailBody}
          emailSubject={emailSubject}
          emailBody={emailBody}
          reminderDaysBefore={reminderDaysBefore}
          onPurchaseEmailSubject={v => { setPurchaseEmailSubject(v); markDirty() }}
          onPurchaseEmailBody={v => { setPurchaseEmailBody(v); markDirty() }}
          onEmailSubject={v => { setEmailSubject(v); markDirty() }}
          onEmailBody={v => { setEmailBody(v); markDirty() }}
          onReminderDaysBefore={v => { setReminderDaysBefore(v); markDirty() }}
          disabled={!isEditable}
          requireAll={requireAll}
        />
      )}

      {isEditable && formTab !== 'tickets' && (
        <div className={styles.formActions}>
          <Button fullWidth onClick={handleSave} disabled={saving || !isDirty}>
            {saving ? 'Сохранение…' : 'Сохранить'}
          </Button>
        </div>
      )}

      {(walk.status === EventStatus.ACTIVE || walk.status === EventStatus.DRAFT) && (
        <div className={styles.dangerZone}>
          {walk.status === EventStatus.ACTIVE && (
            <button type="button" className={styles.dangerBtn} onClick={() => setShowDangerConfirm('cancel')} disabled={danger}>
              Отменить прогулку
            </button>
          )}
          {walk.status === EventStatus.DRAFT && (
            <button type="button" className={styles.dangerBtn} onClick={() => setShowDangerConfirm('delete')} disabled={danger}>
              Удалить черновик
            </button>
          )}
        </div>
      )}

      <Modal
        open={showLeaveConfirm}
        onClose={() => setShowLeaveConfirm(false)}
        title="Несохранённые изменения"
        footer={
          <div className={styles.leaveModalFooter}>
            <Button fullWidth variant="secondary" onClick={() => setShowLeaveConfirm(false)}>Отмена</Button>
            <Button fullWidth variant="destructive" onClick={confirmLeave}>Уйти без сохранения</Button>
          </div>
        }
      >
        <p className={styles.leaveModalText}>
          Вы внесли изменения, которые ещё не сохранены. Если уйти сейчас — они потеряются.
        </p>
      </Modal>

      <Modal
        open={showDangerConfirm !== null}
        onClose={() => setShowDangerConfirm(null)}
        title={showDangerConfirm === 'cancel' ? 'Отменить прогулку?' : 'Удалить черновик?'}
        footer={
          <div className={styles.leaveModalFooter}>
            <Button fullWidth variant="secondary" onClick={() => setShowDangerConfirm(null)}>Назад</Button>
            <Button fullWidth variant="destructive" onClick={confirmDanger} disabled={danger}>
              {showDangerConfirm === 'cancel' ? 'Отменить прогулку' : 'Удалить'}
            </Button>
          </div>
        }
      >
        <p className={styles.leaveModalText}>
          {showDangerConfirm === 'cancel'
            ? 'Прогулка перейдёт в статус «Отменена». Участники не будут уведомлены автоматически.'
            : 'Черновик будет удалён без возможности восстановления.'}
        </p>
      </Modal>
    </div>
  )
}
