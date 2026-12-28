'use client'

import { useState, useTransition, useId } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/buttons/Button'
import { createWalkFull } from '@/app/admin/walks/_actions'
import { ROUTES } from '@/utils/routes'
import { actionErrorMessage } from '@/utils/actionErrorMessage'
import type { Guide, TicketTypeRow } from '@/app/admin/walks/_sections/types'
import { makeKey } from '@/app/admin/walks/_sections/types'
import { WalkSectionMain } from '@/app/admin/walks/_sections/WalkSectionMain'
import { WalkSectionDateTime } from '@/app/admin/walks/_sections/WalkSectionDateTime'
import { WalkSectionGuides } from '@/app/admin/walks/_sections/WalkSectionGuides'
import { WalkSectionCover } from '@/app/admin/walks/_sections/WalkSectionCover'
import { WalkSectionTickets } from '@/app/admin/walks/_sections/WalkSectionTickets'
import { WalkTicketInfoTab } from '@/app/admin/walks/_sections/WalkTicketInfoTab'
import { DEFAULT_REMINDER_DAYS } from '@/lib/reminders/reminderDays'
import { DRAFT_CREATED_PARAM } from '@/app/admin/walks/_sections/types'
import { ticketRowZeroError } from '@/lib/admin/ticketValues'
import styles from '../[id]/walk-edit.module.css'

interface Props {
  guides: Guide[]
}

export function WalkNewForm({ guides }: Props) {
  const router = useRouter()

  const [title, setTitle]       = useState('')
  const [subtitle, setSubtitle] = useState('')
  const [description, setDescription] = useState('')
  const [startsAt, setStartsAt] = useState('')
  const [endsAt, setEndsAt]     = useState('')
  const [location, setLocation] = useState('')
  const [coverUrl, setCoverUrl]         = useState('')
  const [coverCredit, setCoverCredit]   = useState('')
  const [coverAlt, setCoverAlt]         = useState('')
  const [guideId, setGuideId]           = useState('')
  const [tickets, setTickets]           = useState<TicketTypeRow[]>([
    { key: makeKey(), name: 'Стандартный', priceRub: '', capacity: '', description: '' },
  ])
  const [reminderDaysBefore, setReminderDaysBefore] = useState(DEFAULT_REMINDER_DAYS)
  const [ticketDateTime, setTicketDateTime] = useState('')
  const [meetingPoint, setMeetingPoint]     = useState('')
  const [directions, setDirections]         = useState('')
  const [accompaniment, setAccompaniment]   = useState('')
  const [importantInfo, setImportantInfo]   = useState('')
  const [formTab, setFormTab]           = useState<'walk' | 'info'>('walk')

  const [error, setError]       = useState<string | null>(null)
  const [pending, startCreate]  = useTransition()

  const titleId = useId()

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
      coverPhotoAlt: coverAlt.trim() || null,
      guideId: guideId ? Number(guideId) : null,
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
      })),
    }
  }

  function handleSubmit() {
    setError(null)
    if (!title.trim()) { setError('Название обязательно'); return }
    if (!startsAt) { setError('Укажите дату начала'); return }
    const zeroError = ticketRowZeroError(tickets)
    if (zeroError) { setError(zeroError); setFormTab('walk'); return }
    if (startsAt && endsAt && endsAt <= startsAt) { setError('Дата окончания не может быть раньше даты начала'); setFormTab('walk'); return }
    startCreate(async () => {
      try {
        const result = await createWalkFull(buildPayload())
        if (!result.ok) { setError(result.error); return }
        router.push(`/admin/walks/${result.id}?${DRAFT_CREATED_PARAM}=1`)
      } catch (err) {
        setError(actionErrorMessage(err, 'Ошибка при создании'))
      }
    })
  }

  return (
    <div className={styles.page}>

      <div className={styles.topBar}>
        <button type="button" className={styles.backBtn} onClick={() => router.push(ROUTES.admin.walks)}>
          ← Прогулки
        </button>
        <div className={styles.topBarRight}>
          <span className={[styles.badge, styles.badgeDRAFT].join(' ')}>Новая</span>
        </div>
      </div>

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
          className={[styles.formTab, formTab === 'info' ? styles.formTabActive : ''].filter(Boolean).join(' ')}
          onClick={() => setFormTab('info')}
        >
          Информация в билете
        </button>
      </nav>

      {formTab === 'walk' && (
        <div className={styles.sections}>
          <WalkSectionMain
            titleId={titleId}
            title={title} subtitle={subtitle} description={description}
            onTitle={setTitle}
            onSubtitle={setSubtitle}
            onDescription={setDescription}
            autoFocusTitle
          />
          <WalkSectionDateTime
            startsAt={startsAt} endsAt={endsAt} location={location}
            onStartsAt={setStartsAt}
            onEndsAt={setEndsAt}
            onLocation={setLocation}
            requireStartsAt
          />
          <WalkSectionGuides
            guides={guides} guideId={guideId}
            onGuideId={setGuideId}
            placeholderOption
          />
          <WalkSectionCover
            coverUrl={coverUrl}
            onCoverUrl={setCoverUrl}
            coverCredit={coverCredit}
            onCoverCredit={setCoverCredit}
            coverAlt={coverAlt}
            onCoverAlt={setCoverAlt}
          />
          <WalkSectionTickets
            tickets={tickets}
            onChange={setTickets}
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
          reminderDaysBefore={reminderDaysBefore}
          onTicketDateTime={setTicketDateTime}
          onMeetingPoint={setMeetingPoint}
          onDirections={setDirections}
          onAccompaniment={setAccompaniment}
          onImportantInfo={setImportantInfo}
          onReminderDaysBefore={setReminderDaysBefore}
        />
      )}

      <div className={styles.formActions}>
        <Button fullWidth onClick={handleSubmit} disabled={pending || !title.trim() || !startsAt}>
          {pending ? 'Создание…' : 'Создать черновик'}
        </Button>
      </div>

    </div>
  )
}
