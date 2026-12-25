import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// birdid-application-form SC1–SC4

const { birdIdFindMock, requestCreateMock, expeditionFindUniqueMock, checkContactFormRateLimitMock, sendMailMock } = vi.hoisted(() => ({
  birdIdFindMock: vi.fn(),
  requestCreateMock: vi.fn(),
  expeditionFindUniqueMock: vi.fn(),
  checkContactFormRateLimitMock: vi.fn(),
  sendMailMock: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    // The route may read the singleton either way; both answer the same.
    birdId:     { findUnique: birdIdFindMock, findFirst: birdIdFindMock },
    expedition: { findUnique: expeditionFindUniqueMock },
    request:    { create: requestCreateMock },
  },
}))
vi.mock('@/lib/rateLimit', () => ({ checkContactFormRateLimit: checkContactFormRateLimitMock }))
vi.mock('@/lib/mail', () => ({ sendMail: sendMailMock }))

import { POST } from '@/app/api/requests/route'
import { formatBirdIdMessage } from '@/lib/birdid-application'
import { VALID_BIRDID_APPLICATION, VALID_BIRDID_BODY } from '../fixtures/birdidApplication'

const CREATED = { id: '00000000-0000-4000-8000-000000000002' }
const OPEN_BIRDID   = { title: 'BirdID 2027', registrationOpen: true }
const CLOSED_BIRDID = { title: 'BirdID 2027', registrationOpen: false }
const WAITLIST_TITLE = 'Запись в лист ожидания на следующий поток BirdID'
// Moscow date is 2026-12-25 at this instant
const NOW = new Date('2026-12-25T10:00:00Z')

const makePost = (body: unknown) =>
  new Request('http://localhost/api/requests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

const createdData = () => requestCreateMock.mock.calls[0][0].data

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  birdIdFindMock.mockResolvedValue(OPEN_BIRDID)
  requestCreateMock.mockResolvedValue(CREATED)
  checkContactFormRateLimitMock.mockReturnValue({ allowed: true, retryAfterSeconds: 0 })
  sendMailMock.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('POST /api/requests — BIRDID, registration open (SC1)', () => {
  it('returns 201 with the new id', async () => {
    const res = await POST(makePost(VALID_BIRDID_BODY))
    expect(res.status).toBe(201)
    expect(await res.json()).toEqual({ id: CREATED.id })
  })

  it('stores type BIRDID, status OPEN, ФИО as name, and the formatted answers as message', async () => {
    await POST(makePost(VALID_BIRDID_BODY))
    expect(requestCreateMock).toHaveBeenCalledTimes(1)
    expect(createdData()).toEqual({
      type:         'BIRDID',
      expeditionId: null,
      name:         'Анна Иванова',
      email:        'anna@example.com',
      message:      formatBirdIdMessage(VALID_BIRDID_APPLICATION),
      status:       'OPEN',
    })
  })

  it('trims answers before storing them', async () => {
    await POST(makePost({ ...VALID_BIRDID_BODY, name: '  Анна Иванова  ', city: ' Москва ' }))
    expect(createdData().name).toBe('Анна Иванова')
    expect(createdData().message).toContain('Текущее место жительства (город)\nМосква\n')
  })
})

describe('POST /api/requests — BIRDID, registration closed (SC2)', () => {
  it('stores status WAITLIST when registration is closed', async () => {
    birdIdFindMock.mockResolvedValue(CLOSED_BIRDID)
    const res = await POST(makePost(VALID_BIRDID_BODY))
    expect(res.status).toBe(201)
    expect(createdData().status).toBe('WAITLIST')
  })

  it('stores status WAITLIST when there is no BirdId record', async () => {
    birdIdFindMock.mockResolvedValue(null)
    const res = await POST(makePost(VALID_BIRDID_BODY))
    expect(res.status).toBe(201)
    expect(createdData().status).toBe('WAITLIST')
  })

  it('refuses an isWaitlist flag: only the server decides the status', async () => {
    birdIdFindMock.mockResolvedValue(CLOSED_BIRDID)
    await expectRejected({ ...VALID_BIRDID_BODY, isWaitlist: false })
  })
})

// ─── SC3: every error case → 400, nothing written ─────────────────────────────

const REQUIRED_FIELDS = Object.keys(VALID_BIRDID_APPLICATION) as (keyof typeof VALID_BIRDID_APPLICATION)[]
const TEXT_FIELDS = REQUIRED_FIELDS.filter(f => typeof VALID_BIRDID_APPLICATION[f] === 'string')

const without = (field: string) => {
  const body: Record<string, unknown> = { ...VALID_BIRDID_BODY }
  delete body[field]
  return body
}

/**
 * 400, nothing written, no email. `type: 'BIRDID'` itself must be accepted, so the rejection is
 * about the answers. When `field` is given, that field is the one reported.
 */
const expectRejected = async (body: unknown, field?: string) => {
  const res = await POST(makePost(body))
  expect(res.status).toBe(400)
  const json = await res.json() as { issues?: Record<string, unknown> }
  expect(json.issues?.type).toBeUndefined()
  if (field) expect(json.issues?.[field], `issues.${field}`).toBeDefined()
  expect(requestCreateMock).not.toHaveBeenCalled()
  expect(sendMailMock).not.toHaveBeenCalled()
}

describe('POST /api/requests — BIRDID rejected (SC3)', () => {
  it.each(REQUIRED_FIELDS)('missing %s → 400', async (field) => {
    await expectRejected(without(field), field)
  })

  it.each(TEXT_FIELDS)('empty %s → 400', async (field) => {
    await expectRejected({ ...VALID_BIRDID_BODY, [field]: '' }, field)
  })

  it.each(TEXT_FIELDS)('whitespace-only %s → 400', async (field) => {
    await expectRejected({ ...VALID_BIRDID_BODY, [field]: '   ' }, field)
  })

  it.each([
    ['empty',     []],
    ['duplicate', ['TENT', 'TENT']],
    ['unknown',   ['CASTLE']],
  ])('accommodation %s → 400', async (_case, accommodation) => {
    await expectRejected({ ...VALID_BIRDID_BODY, accommodation }, 'accommodation')
  })

  it.each(['car', 'binoculars', 'homework'])('unknown %s value → 400', async (field) => {
    await expectRejected({ ...VALID_BIRDID_BODY, [field]: 'MAYBE' }, field)
  })

  it('«Есть права» is not an answer to the binoculars question', async () => {
    await expectRejected({ ...VALID_BIRDID_BODY, binoculars: 'LICENSE' }, 'binoculars')
  })

  it.each([
    ['impossible date', '2026-02-30'],
    ['wrong format',    '30.01.1990'],
    ['future',          '2027-01-01'],
    ['today',           '2026-12-25'],
    ['before 1900',     '1899-12-31'],
  ])('birthDate %s → 400', async (_case, birthDate) => {
    await expectRejected({ ...VALID_BIRDID_BODY, birthDate }, 'birthDate')
  })

  it.each([
    ['letters',    'call me'],
    ['9 digits',   '999 123 45 6'],
    ['16 digits',  '+7 999 123 45 67 89 012'],
    ['bad symbol', '+7 999 123-45-67 #2'],
  ])('phone %s → 400', async (_case, phone) => {
    await expectRejected({ ...VALID_BIRDID_BODY, phone }, 'phone')
  })

  it.each([
    ['name',       51],
    ['education',  201],
    ['profession', 201],
    ['city',       201],
    ['source',     201],
  ])('%s over the limit (%s chars) → 400', async (field, length) => {
    await expectRejected({ ...VALID_BIRDID_BODY, [field]: 'а'.repeat(length) }, field)
  })

  it.each(['motivation', 'birdExperience', 'readiness', 'about'])('%s over 2000 chars → 400', async (field) => {
    await expectRejected({ ...VALID_BIRDID_BODY, [field]: 'а'.repeat(2001) }, field)
  })

  it('invalid email → 400', async () => {
    await expectRejected({ ...VALID_BIRDID_BODY, email: 'not-an-email' }, 'email')
  })

  it('a message field → 400 (the server writes the message)', async () => {
    await expectRejected({ ...VALID_BIRDID_BODY, message: 'Привет' })
  })

  it('a latinName field → 400: the question was removed (SC17)', async () => {
    await expectRejected({ ...VALID_BIRDID_BODY, latinName: 'Anna Ivanova' })
  })

  it('an expeditionId → 400', async () => {
    await expectRejected({ ...VALID_BIRDID_BODY, expeditionId: '00000000-0000-4000-8000-000000000001' })
  })
})

describe('POST /api/requests — BIRDID accepted edge values', () => {
  it.each([
    ['phone', '8 999 123 45 67'],
    ['phone', '+79991234567'],
    ['birthDate', '1900-01-01'],
    ['birthDate', '2026-12-24'],
    ['name', 'а'.repeat(50)],
    ['about', 'а'.repeat(2000)],
  ])('%s = %s → 201', async (field, value) => {
    const res = await POST(makePost({ ...VALID_BIRDID_BODY, [field]: value }))
    expect(res.status).toBe(201)
  })

  it('every accommodation option at once → 201', async () => {
    const res = await POST(makePost({
      ...VALID_BIRDID_BODY,
      accommodation: ['HOTEL', 'GUESTHOUSE', 'GUESTHOUSE_OWN_GEAR', 'TENT', 'ANYTHING'],
    }))
    expect(res.status).toBe(201)
  })
})

// ─── SC4: emails ──────────────────────────────────────────────────────────────

const mailOf = (kind: string) => sendMailMock.mock.calls.map(c => c[0]).find(m => m.kind === kind)

describe('POST /api/requests — BIRDID emails (SC4)', () => {
  it('emails the team with «Заявка на BirdID», the name and the formatted answers', async () => {
    await POST(makePost(VALID_BIRDID_BODY))
    expect(mailOf('contact-request')?.data).toEqual(expect.objectContaining({
      label:   'Заявка на BirdID',
      name:    'Анна Иванова',
      email:   'anna@example.com',
      message: formatBirdIdMessage(VALID_BIRDID_APPLICATION),
    }))
  })

  it('confirms to the applicant with «Запись на {title}» while registration is open', async () => {
    await POST(makePost(VALID_BIRDID_BODY))
    const mail = mailOf('contact-confirmation')
    expect(mail?.to).toBe('anna@example.com')
    expect(mail?.data.label).toBe('Запись на BirdID 2027')
  })

  it('confirms with the waitlist title while registration is closed', async () => {
    birdIdFindMock.mockResolvedValue(CLOSED_BIRDID)
    await POST(makePost(VALID_BIRDID_BODY))
    expect(mailOf('contact-confirmation')?.data.label).toBe(WAITLIST_TITLE)
  })

  it('the waitlist confirmation promises contact when the next intake opens (SC19)', async () => {
    birdIdFindMock.mockResolvedValue(CLOSED_BIRDID)
    await POST(makePost(VALID_BIRDID_BODY))
    expect(mailOf('contact-confirmation')?.data).toEqual(expect.objectContaining({
      body: 'Спасибо, что заполнили анкету! Когда откроется набор на следующий поток BirdID, мы с вами свяжемся по этой почте.',
      note: 'Если появятся вопросы — напишите нам: birdwatching@mail.ru',
    }))
  })
})
