import { NextRequest, NextResponse } from 'next/server'
import ExcelJS from 'exceljs'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { isAdmin } from '@/lib/auth/permissions'
import { buildUsersWhere, parseUsersTab } from '@/lib/admin/usersWhere'

const MAX_ROWS = 10_000
const FALLBACK_TIME_ZONE = 'Europe/Moscow'

function resolveTimeZone(raw: string | null): string {
  if (!raw) return FALLBACK_TIME_ZONE
  try {
    new Intl.DateTimeFormat('ru-RU', { timeZone: raw })
    return raw
  } catch {
    return FALLBACK_TIME_ZONE
  }
}

export async function GET(req: NextRequest) {
  const session = await auth()
  if (!session || !isAdmin(session.user.role)) {
    return new NextResponse('Forbidden', { status: 403 })
  }

  const sp       = req.nextUrl.searchParams
  const tab      = parseUsersTab(sp.get('tab'))
  const timeZone = resolveTimeZone(sp.get('tz'))

  const users = await prisma.user.findMany({
    where: buildUsersWhere(tab, sp.get('q') ?? ''),
    orderBy: { createdAt: 'desc' },
    select: { email: true, name: true, role: true, blockedAt: true, createdAt: true },
    take: MAX_ROWS,
  })

  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Пользователи')

  ws.columns = [
    { header: 'Email',            key: 'email',     width: 35 },
    { header: 'Имя',              key: 'name',      width: 25 },
    { header: 'Роль',             key: 'role',      width: 14 },
    { header: 'Статус',           key: 'status',    width: 15 },
    { header: 'Дата регистрации', key: 'createdAt', width: 20 },
  ]

  ws.getRow(1).font = { bold: true }

  for (const u of users) {
    ws.addRow({
      email:     u.email,
      name:      u.name,
      role:      u.role,
      status:    u.blockedAt ? 'Заблокирован' : 'Активен',
      createdAt: u.createdAt.toLocaleString('ru-RU', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
        timeZone,
      }),
    })
  }

  const buffer = await wb.xlsx.writeBuffer()
  const date   = new Date().toISOString().slice(0, 10)
  const b64    = Buffer.from(buffer as ArrayBuffer).toString('base64')

  return NextResponse.json({ b64, filename: `users-${date}.xlsx` })
}
