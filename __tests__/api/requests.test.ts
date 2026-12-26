import { describe, it, expect, vi, beforeEach } from 'vitest'

const { expeditionFindUniqueMock, requestCreateMock, checkContactFormRateLimitMock, sendMailMock } = vi.hoisted(() => ({
  expeditionFindUniqueMock: vi.fn(),
  requestCreateMock: vi.fn(),
  checkContactFormRateLimitMock: vi.fn(),
  sendMailMock: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    expedition: { findUnique: expeditionFindUniqueMock },
    request: { create: requestCreateMock },
  },
}))

vi.mock('@/lib/rateLimit', () => ({
  checkContactFormRateLimit: checkContactFormRateLimitMock,
}))

vi.mock('@/lib/mail', () => ({
  sendMail: sendMailMock,
}))

import { POST } from '@/app/api/requests/route'
import {
  HTTP_STATUS_BAD_REQUEST,
  HTTP_STATUS_NOT_FOUND,
} from '@/lib/constants'
import { EventStatus } from '@/generated/prisma/client'

const EXPEDITION_ID = '00000000-0000-4000-8000-000000000001'
const ACTIVE_EXPEDITION = { id: EXPEDITION_ID, status: EventStatus.ACTIVE }
const CREATED_REQUEST = { id: '00000000-0000-4000-8000-000000000002' }

function makePost(body: unknown) {
  return new Request('http://localhost/api/requests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  expeditionFindUniqueMock.mockResolvedValue(ACTIVE_EXPEDITION)
  requestCreateMock.mockResolvedValue(CREATED_REQUEST)
  checkContactFormRateLimitMock.mockReturnValue({ allowed: true, retryAfterSeconds: 0 })
  sendMailMock.mockResolvedValue(undefined)
})

// ─── SC1: valid EXPEDITION body ───────────────────────────────────────────────

describe('POST /api/requests — EXPEDITION happy path', () => {
  it('returns 201 with { id } for a valid EXPEDITION request', async () => {
    const res = await POST(makePost({
      type: 'EXPEDITION',
      expeditionId: EXPEDITION_ID,
      name: 'Полина Смехова',
      email: 'polina@example.com',
      message: 'Хочу присоединиться',
    }))
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body).toEqual({ id: CREATED_REQUEST.id })
  })

  it('creates DB row with type EXPEDITION, status NEW, correct expeditionId', async () => {
    await POST(makePost({
      type: 'EXPEDITION',
      expeditionId: EXPEDITION_ID,
      name: 'Полина Смехова',
      email: 'polina@example.com',
      message: 'Хочу присоединиться',
    }))
    expect(requestCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: 'EXPEDITION',
          expeditionId: EXPEDITION_ID,
          status: 'OPEN',
          name: 'Полина Смехова',
          email: 'polina@example.com',
        }),
      }),
    )
  })

  it('accepts EXPEDITION request without message (message is optional)', async () => {
    const res = await POST(makePost({
      type: 'EXPEDITION',
      expeditionId: EXPEDITION_ID,
      name: 'Полина Смехова',
      email: 'polina@example.com',
    }))
    expect(res.status).toBe(201)
  })

  it('accepts EXPEDITION request with empty message (treats as omitted)', async () => {
    const res = await POST(makePost({
      type: 'EXPEDITION',
      expeditionId: EXPEDITION_ID,
      name: 'Полина Смехова',
      email: 'polina@example.com',
      message: '',
    }))
    expect(res.status).toBe(201)
  })
})

// ─── SC2: private request types (private-request-types SC1, SC4) ─────────────

const PRIVATE_TYPES = [
  ['PRIVATE_WALK',         'Заявка на частную прогулку'],
  ['PRIVATE_CONSULTATION', 'Заявка на консультацию'],
  ['PRIVATE_LECTURE',      'Заявка на лекцию'],
] as const

describe.each(PRIVATE_TYPES)('POST /api/requests — %s happy path', (type, label) => {
  const body = { type, name: 'Иван Иванов', email: 'ivan@example.com', message: 'Хочу организовать' }

  it('returns 201 with { id }', async () => {
    const res = await POST(makePost(body))
    expect(res.status).toBe(201)
    expect(await res.json()).toEqual({ id: CREATED_REQUEST.id })
  })

  it('creates DB row with that type, status OPEN, expeditionId null', async () => {
    await POST(makePost(body))
    expect(requestCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ type, expeditionId: null, status: 'OPEN' }),
      }),
    )
  })

  it('does not call expedition lookup', async () => {
    await POST(makePost(body))
    expect(expeditionFindUniqueMock).not.toHaveBeenCalled()
  })

  it(`emails the team with the label «${label}»`, async () => {
    await POST(makePost(body))
    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'contact-request', data: expect.objectContaining({ label }) }),
    )
  })
})

describe('POST /api/requests — legacy PRIVATE_EVENT (private-request-types SC2)', () => {
  it('returns 400 for type PRIVATE_EVENT', async () => {
    const res = await POST(makePost({
      type: 'PRIVATE_EVENT',
      name: 'Иван Иванов',
      email: 'ivan@example.com',
      message: 'Хочу организовать прогулку',
    }))
    expect(res.status).toBe(HTTP_STATUS_BAD_REQUEST)
    expect(requestCreateMock).not.toHaveBeenCalled()
  })
})

// ─── SC3: EXPEDITION with no expeditionId ────────────────────────────────────

describe('POST /api/requests — EXPEDITION validation', () => {
  it('accepts EXPEDITION without expeditionId (general inquiry)', async () => {
    const res = await POST(makePost({
      type: 'EXPEDITION',
      name: 'Полина',
      email: 'polina@example.com',
      message: 'Хочу',
    }))
    expect(res.status).toBe(201)
  })

  // ─── SC4: non-existent expeditionId ───────────────────────────────────────
  it('returns 404 when expeditionId references no row', async () => {
    expeditionFindUniqueMock.mockResolvedValue(null)
    const res = await POST(makePost({
      type: 'EXPEDITION',
      expeditionId: EXPEDITION_ID,
      name: 'Полина',
      email: 'polina@example.com',
    }))
    expect(res.status).toBe(HTTP_STATUS_NOT_FOUND)
  })

  // ─── SC5: expedition exists but status !== ACTIVE ─────────────────────────
  it('returns 404 when expedition status is DRAFT (not leaked)', async () => {
    expeditionFindUniqueMock.mockResolvedValue({ id: EXPEDITION_ID, status: EventStatus.DRAFT })
    const res = await POST(makePost({
      type: 'EXPEDITION',
      expeditionId: EXPEDITION_ID,
      name: 'Полина',
      email: 'polina@example.com',
    }))
    expect(res.status).toBe(HTTP_STATUS_NOT_FOUND)
  })

  it('returns 404 when expedition status is CANCELLED (not leaked)', async () => {
    expeditionFindUniqueMock.mockResolvedValue({ id: EXPEDITION_ID, status: EventStatus.CANCELLED })
    const res = await POST(makePost({
      type: 'EXPEDITION',
      expeditionId: EXPEDITION_ID,
      name: 'Полина',
      email: 'polina@example.com',
    }))
    expect(res.status).toBe(HTTP_STATUS_NOT_FOUND)
  })
})

// ─── SC6–8: field validation ─────────────────────────────────────────────────

describe('POST /api/requests — required field validation', () => {
  it('returns 400 when name is missing', async () => {
    const res = await POST(makePost({
      type: 'EXPEDITION',
      expeditionId: EXPEDITION_ID,
      email: 'polina@example.com',
    }))
    expect(res.status).toBe(HTTP_STATUS_BAD_REQUEST)
  })

  it('returns 400 when email is missing', async () => {
    const res = await POST(makePost({
      type: 'EXPEDITION',
      expeditionId: EXPEDITION_ID,
      name: 'Полина',
    }))
    expect(res.status).toBe(HTTP_STATUS_BAD_REQUEST)
  })

  it('returns 400 for an invalid email format', async () => {
    const res = await POST(makePost({
      type: 'EXPEDITION',
      expeditionId: EXPEDITION_ID,
      name: 'Полина',
      email: 'not-an-email',
    }))
    expect(res.status).toBe(HTTP_STATUS_BAD_REQUEST)
  })

  it('returns 400 when name exceeds 100 chars', async () => {
    const res = await POST(makePost({
      type: 'EXPEDITION',
      expeditionId: EXPEDITION_ID,
      name: 'А'.repeat(101),
      email: 'polina@example.com',
    }))
    expect(res.status).toBe(HTTP_STATUS_BAD_REQUEST)
  })

  it('returns 400 when name exceeds 50 chars', async () => {
    const res = await POST(makePost({
      type: 'CERTIFICATE',
      name: 'А'.repeat(51),
      email: 'polina@example.com',
      message: 'Вопрос',
    }))
    expect(res.status).toBe(HTTP_STATUS_BAD_REQUEST)
  })

  it('accepts a name of exactly 50 chars', async () => {
    const res = await POST(makePost({
      type: 'CERTIFICATE',
      name: 'А'.repeat(50),
      email: 'polina@example.com',
      message: 'Вопрос',
    }))
    expect(res.status).toBe(201)
  })
})

// ─── SC9/SC10: private types require message, reject expeditionId (private-request-types SC3) ─

describe.each(PRIVATE_TYPES.map(([type]) => type))('POST /api/requests — %s validation', (type) => {
  it('returns 400 when message is missing', async () => {
    const res = await POST(makePost({ type, name: 'Иван', email: 'ivan@example.com' }))
    expect(res.status).toBe(HTTP_STATUS_BAD_REQUEST)
  })

  it('returns 400 when message is empty string', async () => {
    const res = await POST(makePost({ type, name: 'Иван', email: 'ivan@example.com', message: '' }))
    expect(res.status).toBe(HTTP_STATUS_BAD_REQUEST)
  })

  it('returns 400 when expeditionId is supplied', async () => {
    const res = await POST(makePost({
      type,
      expeditionId: EXPEDITION_ID,
      name: 'Иван',
      email: 'ivan@example.com',
      message: 'Хочу',
    }))
    expect(res.status).toBe(HTTP_STATUS_BAD_REQUEST)
  })
})

// ─── general body validation ──────────────────────────────────────────────────

describe('POST /api/requests — general validation', () => {
  it('returns 400 for an unknown type', async () => {
    const res = await POST(makePost({
      type: 'UNKNOWN',
      name: 'Иван',
      email: 'ivan@example.com',
      message: 'Хочу',
    }))
    expect(res.status).toBe(HTTP_STATUS_BAD_REQUEST)
  })

  it('returns 400 for an empty body', async () => {
    const res = await POST(makePost({}))
    expect(res.status).toBe(HTTP_STATUS_BAD_REQUEST)
  })

  it('does not call request.create on validation failure', async () => {
    const res = await POST(makePost({ type: 'EXPEDITION', name: 'Полина', email: 'bad' }))
    expect(res.status).toBe(HTTP_STATUS_BAD_REQUEST)
    expect(requestCreateMock).not.toHaveBeenCalled()
  })
})
