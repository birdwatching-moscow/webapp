import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { z, type ZodType } from 'zod'
import { auth } from '@/lib/auth'
import { isAdmin } from '@/lib/auth/permissions'
import { Prisma } from '@/generated/prisma/client'
import { ROUTES } from '@/utils/routes'
import {
  HTTP_STATUS_BAD_REQUEST,
  HTTP_STATUS_FORBIDDEN,
  HTTP_STATUS_INTERNAL_SERVER_ERROR,
  HTTP_STATUS_NOT_FOUND,
  HTTP_STATUS_UNAUTHORIZED,
} from '@/lib/constants'

// Shared plumbing for the /api/admin/faq route handlers.

const PRISMA_RECORD_NOT_FOUND = 'P2025'

export const FAQ_ERRORS = {
  unauthorized: 'Требуется вход',
  forbidden: 'Недостаточно прав',
  badJson: 'Некорректный запрос',
  badId: 'Некорректный id',
  notFound: 'Вопрос не найден',
  server: 'Не удалось сохранить изменения',
} as const

export const errorResponse = (status: number, error: string) => NextResponse.json({ error }, { status })

/** null when the caller is an admin; otherwise the 401/403 response to return. */
export const requireAdminResponse = async (): Promise<NextResponse | null> => {
  const session = await auth()
  if (!session) return errorResponse(HTTP_STATUS_UNAUTHORIZED, FAQ_ERRORS.unauthorized)
  if (!isAdmin(session.user.role)) return errorResponse(HTTP_STATUS_FORBIDDEN, FAQ_ERRORS.forbidden)
  return null
}

/** Parses the JSON body; a 400 carries the first Russian validation message as `error`. */
export const parseBody = async <T>(
  req: Request,
  schema: ZodType<T>,
): Promise<{ data: T } | { response: NextResponse }> => {
  const body: unknown = await req.json().catch(() => undefined)
  if (body === undefined) return { response: errorResponse(HTTP_STATUS_BAD_REQUEST, FAQ_ERRORS.badJson) }

  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    return {
      response: NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? FAQ_ERRORS.badJson, issues: z.flattenError(parsed.error).fieldErrors },
        { status: HTTP_STATUS_BAD_REQUEST },
      ),
    }
  }
  return { data: parsed.data }
}

export const isRecordNotFound = (e: unknown): boolean =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === PRISMA_RECORD_NOT_FOUND

export const notFoundOrServerError = (e: unknown) =>
  isRecordNotFound(e)
    ? errorResponse(HTTP_STATUS_NOT_FOUND, FAQ_ERRORS.notFound)
    : errorResponse(HTTP_STATUS_INTERNAL_SERVER_ERROR, FAQ_ERRORS.server)

/** Every successful FAQ change must show on /faq right away. */
export const revalidatePublicFaq = () => revalidatePath(ROUTES.faq)
