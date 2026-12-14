import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { faqCreateSchema } from '@/lib/validation/faq'
import { HTTP_STATUS_CREATED, HTTP_STATUS_INTERNAL_SERVER_ERROR } from '@/lib/constants'
import { createLogger } from '@/lib/logger'
import { FAQ_ADMIN_SELECT, FAQ_ORDER_BY } from '@/lib/faqQuery'
import {
  FAQ_ERRORS,
  errorResponse,
  parseBody,
  requireAdminResponse,
  revalidatePublicFaq,
} from '@/lib/admin/faqRoute'

const log = createLogger('admin:faq')

/** All FAQ items, published or not, in display order. */
export const GET: (req: Request) => Promise<NextResponse> = async () => {
  const denied = await requireAdminResponse()
  if (denied) return denied

  const items = await prisma.faq.findMany({ select: FAQ_ADMIN_SELECT, orderBy: FAQ_ORDER_BY })
  return NextResponse.json(items)
}

/** Creates an item at the end of the list. */
export async function POST(req: Request) {
  const denied = await requireAdminResponse()
  if (denied) return denied

  const parsed = await parseBody(req, faqCreateSchema)
  if ('response' in parsed) return parsed.response

  try {
    const item = await prisma.$transaction(async tx => {
      const { _max } = await tx.faq.aggregate({ _max: { order: true } })
      return tx.faq.create({
        data: { ...parsed.data, order: (_max.order ?? 0) + 1 },
        select: FAQ_ADMIN_SELECT,
      })
    })
    revalidatePublicFaq()
    return NextResponse.json(item, { status: HTTP_STATUS_CREATED })
  } catch (e) {
    log.error('create failed', { error: e instanceof Error ? e.message : String(e) })
    return errorResponse(HTTP_STATUS_INTERNAL_SERVER_ERROR, FAQ_ERRORS.server)
  }
}
