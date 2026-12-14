import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { faqUpdateSchema } from '@/lib/validation/faq'
import { HTTP_STATUS_BAD_REQUEST } from '@/lib/constants'
import { createLogger } from '@/lib/logger'
import { FAQ_ADMIN_SELECT } from '@/lib/faqQuery'
import { parsePositiveIntId } from '@/utils/parsePositiveIntId'
import {
  FAQ_ERRORS,
  errorResponse,
  isRecordNotFound,
  notFoundOrServerError,
  parseBody,
  requireAdminResponse,
  revalidatePublicFaq,
} from '@/lib/admin/faqRoute'

const log = createLogger('admin:faq')

type Context = { params: Promise<{ id: string }> }

const logUnexpected = (action: string, id: number, e: unknown) => {
  if (!isRecordNotFound(e)) log.error(`${action} failed`, { id, error: e instanceof Error ? e.message : String(e) })
}

/** Updates question / answer / published — only the fields sent. */
export async function PATCH(req: Request, context: Context) {
  const denied = await requireAdminResponse()
  if (denied) return denied

  const id = parsePositiveIntId((await context.params).id)
  if (id === null) return errorResponse(HTTP_STATUS_BAD_REQUEST, FAQ_ERRORS.badId)

  const parsed = await parseBody(req, faqUpdateSchema)
  if ('response' in parsed) return parsed.response

  try {
    const item = await prisma.faq.update({ where: { id }, data: parsed.data, select: FAQ_ADMIN_SELECT })
    revalidatePublicFaq()
    return NextResponse.json(item)
  } catch (e) {
    logUnexpected('update', id, e)
    return notFoundOrServerError(e)
  }
}

export async function DELETE(_req: Request, context: Context) {
  const denied = await requireAdminResponse()
  if (denied) return denied

  const id = parsePositiveIntId((await context.params).id)
  if (id === null) return errorResponse(HTTP_STATUS_BAD_REQUEST, FAQ_ERRORS.badId)

  try {
    await prisma.faq.delete({ where: { id }, select: { id: true } })
    revalidatePublicFaq()
    return NextResponse.json({ ok: true })
  } catch (e) {
    logUnexpected('delete', id, e)
    return notFoundOrServerError(e)
  }
}
