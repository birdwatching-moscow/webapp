import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { reorderRows } from '@/lib/reorderRows'
import { faqReorderSchema, FAQ_MESSAGES } from '@/lib/validation/faq'
import { HTTP_STATUS_BAD_REQUEST, HTTP_STATUS_INTERNAL_SERVER_ERROR } from '@/lib/constants'
import { createLogger } from '@/lib/logger'
import { FAQ_ERRORS, errorResponse, parseBody, requireAdminResponse, revalidatePublicFaq } from '@/lib/admin/faqRoute'

// A static segment: Next routes /api/admin/faq/reorder here, never to [id].

const log = createLogger('admin:faq')

/**
 * Sets every item's position. The payload must list exactly the items that exist,
 * so a list that went stale (another admin added or deleted one) is rejected.
 */
export async function PATCH(req: Request) {
  const denied = await requireAdminResponse()
  if (denied) return denied

  const parsed = await parseBody(req, faqReorderSchema)
  if ('response' in parsed) return parsed.response
  const { items } = parsed.data

  try {
    const existing = await prisma.faq.findMany({ select: { id: true } })
    const existingIds = new Set(existing.map(row => row.id))
    const sameSet = items.length === existingIds.size && items.every(item => existingIds.has(item.id))
    if (!sameSet) return errorResponse(HTTP_STATUS_BAD_REQUEST, FAQ_MESSAGES.badOrder)

    await reorderRows(items, (id, order) =>
      prisma.faq.update({ where: { id }, data: { order }, select: { id: true } }),
    )
    revalidatePublicFaq()
    return NextResponse.json({ ok: true })
  } catch (e) {
    log.error('reorder failed', { error: e instanceof Error ? e.message : String(e) })
    return errorResponse(HTTP_STATUS_INTERNAL_SERVER_ERROR, FAQ_ERRORS.server)
  }
}
