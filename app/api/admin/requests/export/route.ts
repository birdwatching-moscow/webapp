import { NextRequest, NextResponse } from 'next/server'
import ExcelJS from 'exceljs'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { isAdmin } from '@/lib/auth/permissions'
import { RequestStatus } from '@/generated/prisma/client'
import { buildRequestsWhere, parseRequestsParams } from '@/app/admin/requests/_params'
import { TYPE_LABELS } from '@/app/admin/requests/_constants'
import type { RawParams } from '@/app/admin/_shared/listUtils'
import { EXCEL_DATE_TIME_STYLE, resolveExportTimeZone, toExcelDateTime } from '@/lib/admin/exportDateTime'

const STATUS_LABELS: Record<RequestStatus, string> = {
  NEW:         'Новая',
  WAITLIST:    'Лист ожидания',
  OPEN:        'Открыта',
  IN_PROGRESS: 'В работе',
  CLOSED:      'Закрыта',
}

export async function GET(req: NextRequest) {
  const session = await auth()
  if (!session || !isAdmin(session.user.role)) {
    return new NextResponse('Forbidden', { status: 403 })
  }

  // Same filters as the list page, so the file matches what the admin sees
  const sp = req.nextUrl.searchParams
  const params: RawParams = { q: sp.get('q') ?? undefined, status: sp.getAll('status'), type: sp.getAll('type') }
  const where = buildRequestsWhere(parseRequestsParams(params))
  const timeZone = resolveExportTimeZone(sp.get('tz'))

  const requests = await prisma.request.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: { expedition: { select: { title: true } } },
    take: 10_000,
  })

  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Заявки')

  ws.columns = [
    { header: 'ID',         key: 'id',         width: 38 },
    { header: 'Статус',     key: 'status',      width: 15 },
    { header: 'Тип',        key: 'type',        width: 20 },
    { header: 'Имя',        key: 'name',        width: 25 },
    { header: 'Email',      key: 'email',       width: 30 },
    { header: 'Экспедиция', key: 'expedition',  width: 40 },
    { header: 'Сообщение',  key: 'message',     width: 60 },
    { header: 'Дата',       key: 'createdAt',   width: 20, style: EXCEL_DATE_TIME_STYLE },
  ]

  ws.getRow(1).font = { bold: true }

  for (const r of requests) {
    ws.addRow({
      id:          r.id,
      status:      STATUS_LABELS[r.status] ?? r.status,
      type:        TYPE_LABELS[r.type],
      name:        r.name,
      email:       r.email,
      expedition:  r.expedition?.title ?? '',
      message:     r.message,
      createdAt:   toExcelDateTime(r.createdAt, timeZone),
    })
  }

  const buffer = await wb.xlsx.writeBuffer()
  const date   = new Date().toISOString().slice(0, 10)
  const b64    = Buffer.from(buffer as ArrayBuffer).toString('base64')

  return NextResponse.json({ b64, filename: `requests-${date}.xlsx` })
}
