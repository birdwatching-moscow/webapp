import { describe, it, expect, vi, beforeEach } from 'vitest'

// request-form-texts: the applicant's confirmation email per form, and QUESTION is gone.

const { birdIdFindMock, requestCreateMock, expeditionFindUniqueMock, checkContactFormRateLimitMock, sendMailMock } = vi.hoisted(() => ({
  birdIdFindMock: vi.fn(),
  requestCreateMock: vi.fn(),
  expeditionFindUniqueMock: vi.fn(),
  checkContactFormRateLimitMock: vi.fn(),
  sendMailMock: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    birdId:     { findUnique: birdIdFindMock, findFirst: birdIdFindMock },
    expedition: { findUnique: expeditionFindUniqueMock },
    request:    { create: requestCreateMock },
  },
}))
vi.mock('@/lib/rateLimit', () => ({ checkContactFormRateLimit: checkContactFormRateLimitMock }))
vi.mock('@/lib/mail', () => ({ sendMail: sendMailMock }))

import { POST } from '@/app/api/requests/route'
import { VALID_BIRDID_BODY } from '../fixtures/birdidApplication'

const EXPEDITION_ID = '00000000-0000-4000-8000-000000000001'
const EXPEDITION = { id: EXPEDITION_ID, status: 'ACTIVE', title: 'Алтай' }
const CONTACT = { name: 'Анна', email: 'anna@example.com' }

const makePost = (body: unknown) =>
  new Request('http://localhost/api/requests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

type Mail = { to: string; kind: string; data: Record<string, string> }
const mailOf = (kind: string): Mail | undefined =>
  sendMailMock.mock.calls.map(c => c[0] as Mail).find(m => m.kind === kind)

beforeEach(() => {
  vi.clearAllMocks()
  birdIdFindMock.mockResolvedValue({ title: 'BirdID 2027', registrationOpen: true })
  expeditionFindUniqueMock.mockResolvedValue(EXPEDITION)
  requestCreateMock.mockResolvedValue({ id: 'r-1' })
  checkContactFormRateLimitMock.mockReturnValue({ allowed: true, retryAfterSeconds: 0 })
  sendMailMock.mockResolvedValue(undefined)
})

describe('confirmation email label names the topic, so the subject does not repeat «заявка»', () => {
  it.each([
    ['CERTIFICATE',          'Сертификат'],
    ['PRIVATE_WALK',         'Частная прогулка'],
    ['PRIVATE_CONSULTATION', 'Частная консультация'],
    ['PRIVATE_LECTURE',      'Частная лекция'],
  ] as const)('%s → «%s»', async (type, label) => {
    await POST(makePost({ type, ...CONTACT, message: 'Детали' }))
    expect(mailOf('contact-confirmation')?.data.label).toBe(label)
  })

  it('an expedition request without an expedition is labelled «Экспедиция»', async () => {
    await POST(makePost({ type: 'EXPEDITION', ...CONTACT }))
    expect(mailOf('contact-confirmation')?.data.label).toBe('Экспедиция')
  })
})

describe('expedition waitlist: the email repeats «свяжемся, если появятся места»', () => {
  it('a waitlist request gets the waitlist body and note', async () => {
    await POST(makePost({ type: 'EXPEDITION', expeditionId: EXPEDITION_ID, ...CONTACT, isWaitlist: true }))
    expect(mailOf('contact-confirmation')?.data).toEqual(expect.objectContaining({
      expeditionTitle: 'Алтай',
      body: 'Вы записаны в лист ожидания. Если появятся свободные места — мы с вами свяжемся по этой почте.',
      note: 'Если появятся вопросы — напишите нам: birdwatching@mail.ru',
    }))
  })
})

describe('BirdID with registration open: the email mentions the interview', () => {
  it('sends the interview body', async () => {
    await POST(makePost(VALID_BIRDID_BODY))
    expect(mailOf('contact-confirmation')?.data.body).toBe(
      'Мы получили вашу анкету и напишем вам по этой почте, чтобы договориться о собеседовании.',
    )
  })
})

describe('QUESTION is no longer a request type', () => {
  it('a QUESTION request is rejected with 400 on its type and stores nothing', async () => {
    const res = await POST(makePost({ type: 'QUESTION', ...CONTACT, message: 'Вопрос' }))
    expect(res.status).toBe(400)
    expect(requestCreateMock).not.toHaveBeenCalled()
    expect(sendMailMock).not.toHaveBeenCalled()
  })
})
