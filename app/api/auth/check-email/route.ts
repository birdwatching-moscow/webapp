import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { validateRequest } from '@/lib/api/validate'
import { withRateLimit } from '@/lib/api/withRateLimit'

const checkEmailSchema = z.object({ email: z.string().email() })

async function handlePost(req: Request) {
  const result = await validateRequest(req, checkEmailSchema)
  if (!result.success) return result.response

  const { email } = result.data
  const user = await prisma.user.findFirst({
    where: { email, deletedAt: null },
    select: { id: true },
  })

  return NextResponse.json({ registered: !!user })
}

export const POST = withRateLimit('checkEmail', handlePost)
