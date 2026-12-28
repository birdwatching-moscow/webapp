'use server'
import { revalidatePath } from 'next/cache'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { deliverMail, isMailConfigured, sendMail } from '@/lib/mail'
import { checkRateLimit } from '@/lib/rateLimit'
import { createAppLogger } from '@/lib/appLogger'
import { isSuperAdmin } from '@/lib/auth/permissions'
import { Prisma } from '@/generated/prisma/client'
import { alertRecipientsSchema } from '@/lib/alerts/recipientsSchema'
import { fallbackAlertRecipients, readAlertRecipients, setAlertRecipients } from '@/lib/alertRecipients'
import { ROUTES } from '@/utils/routes'

const log = createAppLogger('admin:audit')

export type AlertRecipientsState =
  | { ok: true; changed: boolean }
  | { ok: false; error: string }
  | null

const NO_ACCESS = 'Нет доступа'
const GENERIC_ERROR = 'Не удалось сохранить, попробуйте ещё раз'
const CONCURRENT_EDIT = 'Список изменили одновременно, попробуйте ещё раз'
const UNIQUE_CONSTRAINT_FAILED = 'P2002'

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every(x => b.includes(x))

/**
 * SUPERADMIN-only: replace the error-alert recipient list. On a change, emails the old AND new
 * recipients (so a hijacked account cannot silently redirect alerts) and writes an audit warning
 * with ids/counts only — never addresses.
 */
export async function saveAlertRecipients(
  _prev: AlertRecipientsState,
  formData: FormData,
): Promise<AlertRecipientsState> {
  const session = await auth()
  if (!session || !isSuperAdmin(session.user.role)) return { ok: false, error: NO_ACCESS }
  const actorId = session.user.id

  const parsed = alertRecipientsSchema.safeParse(String(formData.get('recipients') ?? ''))
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? GENERIC_ERROR }
  const newList = parsed.data

  const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { name: true } })
  if (!actor) return { ok: false, error: GENERIC_ERROR }

  let oldDb: string[]
  try {
    const result = await prisma.$transaction(async (tx) => {
      const current = (await tx.alertRecipient.findMany({ select: { email: true }, orderBy: { createdAt: 'asc' } }))
        .map(r => r.email)
      if (sameSet(current, newList)) return { changed: false as const, current }
      await tx.alertRecipient.deleteMany({})
      await tx.alertRecipient.createMany({ data: newList.map(email => ({ email, createdById: actorId })) })
      return { changed: true as const, current }
    })
    if (!result.changed) return { ok: true, changed: false }
    oldDb = result.current
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === UNIQUE_CONSTRAINT_FAILED) {
      return { ok: false, error: CONCURRENT_EDIT }
    }
    // Unexpected (e.g. DB down, missing migration): the admin only sees a generic message, so the cause goes to the logs.
    log.error('saving alert recipients failed', { actorId, err: err instanceof Error ? err.message : String(err) })
    return { ok: false, error: GENERIC_ERROR }
  }

  // An empty table meant the env/default list was in effect — those people are told too.
  const oldEffective = oldDb.length > 0 ? oldDb : fallbackAlertRecipients()
  setAlertRecipients(newList)
  log.warn('admin action: alert recipients changed', { actorId, oldCount: oldEffective.length, newCount: newList.length })

  try {
    await sendMail({
      to: [...new Set([...oldEffective, ...newList])],
      kind: 'alert-recipients-changed',
      data: {
        oldList: oldEffective.join('\n'),
        newList: newList.join('\n'),
        actorName: actor.name,
        changedAt: new Date().toISOString(),
      },
    })
  } catch {
    // The list is saved; a failed notice must not undo or fail the save.
  }

  revalidatePath(ROUTES.admin.alerts)
  return { ok: true, changed: true }
}

export type AlertTestFailure = 'forbidden' | 'throttled' | 'not-configured' | 'no-recipients' | 'send-failed' | 'error'

export type AlertTestState =
  | { ok: true; count: number }
  | { ok: false; code: AlertTestFailure; error: string }

const ALERT_TEST_ERRORS: Record<Exclude<AlertTestFailure, 'throttled'>, string> = {
  forbidden: NO_ACCESS,
  'not-configured': 'Почта не настроена на этом сервере. Сообщите разработчикам.',
  'no-recipients': 'Список получателей пуст: письма об ошибках некому отправлять.',
  // Names the BetterStack record to look for; the log messages below must never contain that phrase.
  'send-failed': 'Почтовый сервис не принял письмо. Подробности в BetterStack: запись «mail send failed». Сообщите разработчикам.',
  error: 'Не удалось отправить, попробуйте ещё раз',
}

const alertTestFailed = (code: Exclude<AlertTestFailure, 'throttled'>): AlertTestState =>
  ({ ok: false, code, error: ALERT_TEST_ERRORS[code] })

/**
 * SUPERADMIN-only: sends a clearly marked test email to the current alert recipients, so the
 * whole alert-email path (Postbox credentials, provider, recipient list) can be checked without
 * waiting for a real failure. Goes straight to deliverMail — never through log.error / alertSink,
 * which would trip «Error spike» and send a real alert. Audit logs carry ids and counts only.
 */
export async function sendAlertTestEmail(): Promise<AlertTestState> {
  const session = await auth()
  if (!session || !isSuperAdmin(session.user.role)) return alertTestFailed('forbidden')
  const actorId = session.user.id

  const { allowed, retryAfterSeconds } = await checkRateLimit(actorId, 'alertTest')
  if (!allowed) {
    return { ok: false, code: 'throttled', error: `Тестовое письмо уже отправляли. Повторите через ${retryAfterSeconds} с.` }
  }

  const notSent = (reason: 'not-configured' | 'no-recipients' | 'send-failed'): AlertTestState => {
    log.warn('admin action: test alert email not sent', { actorId, reason })
    return alertTestFailed(reason)
  }

  if (!isMailConfigured()) return notSent('not-configured')

  const { list } = await readAlertRecipients()
  if (list.length === 0) return notSent('no-recipients')

  const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { name: true } })
  if (!actor) return alertTestFailed('error')

  let accepted = false
  try {
    accepted = await deliverMail({
      to: list,
      kind: 'alert-test',
      data: { time: new Date().toISOString(), actorName: actor.name },
    })
  } catch {
    accepted = false // deliverMail never throws; treat a surprise like a refusal
  }
  if (!accepted) return notSent('send-failed')

  log.warn('admin action: test alert email sent', { actorId, recipientCount: list.length })
  return { ok: true, count: list.length }
}
