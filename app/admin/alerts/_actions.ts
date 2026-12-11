'use server'
import { revalidatePath } from 'next/cache'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { sendMail } from '@/lib/mail'
import { createAppLogger } from '@/lib/appLogger'
import { isSuperAdmin } from '@/lib/auth/permissions'
import { Prisma } from '@/generated/prisma/client'
import { alertRecipientsSchema } from '@/lib/alerts/recipientsSchema'
import { fallbackAlertRecipients, setAlertRecipients } from '@/lib/alertRecipients'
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
