import { NextResponse } from 'next/server'
import type { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { validateRequest } from '@/lib/api/validate'
import { EventStatus, RequestStatus, RequestType } from '@/generated/prisma/client'
import { requestBodySchema } from '@/lib/validation/requests'
import { sendMail } from '@/lib/mail'
import { checkContactFormRateLimit } from '@/lib/rateLimit'
import {
  ADMIN_EMAIL,
  HTTP_STATUS_CREATED,
  HTTP_STATUS_NOT_FOUND,
  HTTP_STATUS_TOO_MANY_REQUESTS,
  HTTP_STATUS_INTERNAL_SERVER_ERROR,
} from '@/lib/constants'
import { createAppLogger } from '@/lib/appLogger'
import { getClientIp } from '@/lib/clientIp'
import { getBirdIdRegistration } from '@/lib/birdid'
import { BIRDID_FORM_LABELS, birdIdFormTitle, formatBirdIdMessage } from '@/lib/birdid-application'
import { CONTACT_FORM_LABELS, REQUEST_TOPIC_LABELS } from '@/lib/contact-form-labels'

const log = createAppLogger('requests')

/** Label in the team's notification email; the applicant's email names the topic instead. */
const REQUEST_TYPE_LABEL: Record<RequestType, string> = {
  EXPEDITION:           'Заявка на экспедицию',
  CERTIFICATE:          'Заявка на сертификат',
  PRIVATE_WALK:         'Заявка на частную прогулку',
  PRIVATE_CONSULTATION: 'Заявка на консультацию',
  PRIVATE_LECTURE:      'Заявка на лекцию',
  BIRDID:               'Заявка на BirdID',
}

type RequestRecord = {
  expeditionId: string | null
  message: string
  status: RequestStatus
  /** Label in the applicant's confirmation email: the topic, or BirdID's title */
  confirmationLabel: string
  /** Main sentence and footer of the confirmation email, when the defaults don't fit */
  confirmationBody?: string
  confirmationNote?: string
  expeditionTitle?: string
}

type RequestBody = z.infer<typeof requestBodySchema>

/** What to store for a validated body; null when its expedition is not open for requests. */
async function toRecord(data: RequestBody): Promise<RequestRecord | null> {
  if (data.type === RequestType.BIRDID) {
    // Registration state comes from the database, never from the browser.
    const birdId = await getBirdIdRegistration()
    const registrationOpen = birdId?.registrationOpen === true
    return {
      expeditionId:      null,
      message:           formatBirdIdMessage(data),
      status:            registrationOpen ? RequestStatus.OPEN : RequestStatus.WAITLIST,
      confirmationLabel: birdIdFormTitle(registrationOpen, birdId?.title ?? ''),
      // Open: we write to arrange the interview. Waitlist: we write when the next intake opens.
      ...(registrationOpen
        ? { confirmationBody: BIRDID_FORM_LABELS.openEmailBody }
        : {
            confirmationBody: BIRDID_FORM_LABELS.waitlistEmailBody,
            confirmationNote: CONTACT_FORM_LABELS.waitlistEmailNote,
          }),
    }
  }

  if (data.type === RequestType.EXPEDITION) {
    let expeditionTitle: string | undefined
    if (data.expeditionId) {
      const expedition = await prisma.expedition.findUnique({
        where: { id: data.expeditionId },
        select: { id: true, status: true, title: true },
      })
      if (!expedition || expedition.status !== EventStatus.ACTIVE) return null
      expeditionTitle = expedition.title
    }
    const isWaitlist = data.isWaitlist === true
    return {
      expeditionId:      data.expeditionId ?? null,
      message:           data.message ?? '',
      status:            isWaitlist ? RequestStatus.WAITLIST : RequestStatus.OPEN,
      confirmationLabel: REQUEST_TOPIC_LABELS.EXPEDITION,
      expeditionTitle,
      // On the waitlist we write when places open up, not within 24 hours.
      ...(isWaitlist ? {
        confirmationBody: CONTACT_FORM_LABELS.expeditionWaitlistEmailBody,
        confirmationNote: CONTACT_FORM_LABELS.waitlistEmailNote,
      } : {}),
    }
  }

  return {
    expeditionId:      null,
    message:           data.message,
    status:            RequestStatus.OPEN,
    confirmationLabel: REQUEST_TOPIC_LABELS[data.type],
  }
}

export async function POST(req: Request): Promise<NextResponse> {
  const ip = getClientIp(req)
  const rateLimit = checkContactFormRateLimit(ip)
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests' },
      { status: HTTP_STATUS_TOO_MANY_REQUESTS, headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) } }
    )
  }

  // Honeypot: bots fill hidden fields; humans leave them empty
  const rawBody = await req.clone().json().catch(() => ({})) as Record<string, unknown>
  if (rawBody._hp) {
    return NextResponse.json({ id: 'ok' }, { status: HTTP_STATUS_CREATED })
  }

  const validation = await validateRequest(req, requestBodySchema)
  if (!validation.success) return validation.response

  const data = validation.data

  try {
    const record = await toRecord(data)
    if (!record) {
      return NextResponse.json({ error: 'Expedition not found' }, { status: HTTP_STATUS_NOT_FOUND })
    }

    const request = await prisma.request.create({
      data: {
        type:         data.type,
        expeditionId: record.expeditionId,
        name:         data.name,
        email:        data.email,
        message:      record.message,
        status:       record.status,
      },
    })

    const label = REQUEST_TYPE_LABEL[data.type]
    const { expeditionTitle, confirmationBody, confirmationNote } = record

    sendMail({
      to: ADMIN_EMAIL,
      kind: 'contact-request',
      data: { label, name: data.name, email: data.email, message: record.message },
    }).catch(err => log.error('contact-request mail failed', { err }))

    sendMail({
      to: data.email,
      kind: 'contact-confirmation',
      data: {
        label: record.confirmationLabel,
        ...(expeditionTitle ? { expeditionTitle } : {}),
        ...(confirmationBody ? { body: confirmationBody } : {}),
        ...(confirmationNote ? { note: confirmationNote } : {}),
      },
    }).catch(err => log.error('contact-confirmation mail failed', { err }))

    return NextResponse.json({ id: request.id }, { status: HTTP_STATUS_CREATED })
  } catch (err) {
    log.error('POST /api/requests failed', { err })
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: HTTP_STATUS_INTERNAL_SERVER_ERROR }
    )
  }
}
