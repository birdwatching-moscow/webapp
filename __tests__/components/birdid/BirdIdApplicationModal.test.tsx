import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'

// birdid-application-form SC9–SC13

const { sessionMock } = vi.hoisted(() => ({
  sessionMock: { current: null as null | { user: { name: string; email: string } } },
}))

vi.mock('@/lib/api/requests', () => ({ submitContactRequest: vi.fn() }))
vi.mock('next-auth/react', () => ({
  useSession: () => ({
    data: sessionMock.current,
    status: sessionMock.current ? 'authenticated' : 'unauthenticated',
  }),
}))

import { BirdIdApplicationModal } from '@/components/birdid/BirdIdApplicationModal'
import { submitContactRequest } from '@/lib/api/requests'
import { CONTACT_FORM_LABELS } from '@/lib/contact-form-labels'
import { AUTH_ERRORS } from '@/lib/auth-errors'
import {
  ACCOMMODATION_QUESTION,
  BINOCULARS_QUESTION,
  BIRDID_CHOICE_QUESTIONS,
  BIRDID_TEXT_QUESTIONS,
  CAR_QUESTION,
  HOMEWORK_QUESTION,
  VALID_BIRDID_APPLICATION,
} from '../../fixtures/birdidApplication'

const SUBTITLE = 'Для того, чтобы подать заявку на обучение BirdID, заполните анкету.'
const REQUIRED = 'Обязательный вопрос'
const OPEN_SUCCESS   = 'Спасибо! Мы получили вашу анкету и напишем вам на почту, чтобы договориться о собеседовании.'
const CLOSED_SUCCESS = 'Спасибо! Мы добавили вас в лист ожидания и напишем, когда откроется запись на следующий поток.'

const renderModal = (registrationOpen = true) =>
  render(
    <BirdIdApplicationModal open onClose={vi.fn()} courseTitle="BirdID 2027" registrationOpen={registrationOpen} />,
  )

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement | HTMLTextAreaElement
const group = (name: string) => screen.getByRole('group', { name })
const pick = (question: string, option: string) =>
  fireEvent.click(within(group(question)).getByRole(question === ACCOMMODATION_QUESTION ? 'checkbox' : 'radio', { name: option }))
const consent = () => screen.getByRole('checkbox', { name: /обработку/ })
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Отправить' }))

const fillValid = () => {
  for (const [label, key] of BIRDID_TEXT_QUESTIONS) {
    fireEvent.change(field(label), { target: { value: VALID_BIRDID_APPLICATION[key] } })
  }
  pick(CAR_QUESTION, 'Есть права')
  pick(ACCOMMODATION_QUESTION, 'Палатка')
  pick(ACCOMMODATION_QUESTION, 'Гостиница')
  pick(BINOCULARS_QUESTION, 'Да')
  pick(HOMEWORK_QUESTION, 'Да')
  fireEvent.click(consent())
}

beforeEach(() => {
  vi.clearAllMocks()
  sessionMock.current = null
})

describe('BirdIdApplicationModal — layout (SC9)', () => {
  it('is a dialog with the open-registration title and the subtitle', () => {
    renderModal(true)
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Запись на BirdID 2027')).toBeInTheDocument()
    expect(within(dialog).getByText(SUBTITLE)).toBeInTheDocument()
  })

  it('shows the waitlist title while registration is closed', () => {
    renderModal(false)
    expect(screen.getByText('Запись в лист ожидания на следующий поток BirdID')).toBeInTheDocument()
    expect(screen.queryByText('Запись на BirdID 2027')).toBeNull()
  })

  it.each(BIRDID_TEXT_QUESTIONS)('«%s» is a labelled field', (label) => {
    renderModal()
    expect(field(label)).toBeInTheDocument()
  })

  it('uses email, date, tel inputs and textareas for long answers', () => {
    renderModal()
    expect(field('Имейл адреса')).toHaveAttribute('type', 'email')
    expect(field('Дата рождения')).toHaveAttribute('type', 'date')
    expect(field('Мобильный телефон')).toHaveAttribute('type', 'tel')
    for (const [label, key] of BIRDID_TEXT_QUESTIONS) {
      if (['motivation', 'birdExperience', 'readiness', 'about'].includes(key)) {
        expect(field(label).tagName).toBe('TEXTAREA')
      }
    }
  })

  it.each(BIRDID_CHOICE_QUESTIONS)('«%s» is a labelled group', (question) => {
    renderModal()
    expect(group(question)).toBeInTheDocument()
  })

  it('choice questions offer exactly the Google Form options', () => {
    renderModal()
    const expectOptions = (q: string, role: 'radio' | 'checkbox', options: string[]) => {
      const g = within(group(q))
      expect(g.getAllByRole(role)).toHaveLength(options.length)
      for (const name of options) expect(g.getByRole(role, { name })).toBeInTheDocument()
    }
    expectOptions(CAR_QUESTION, 'radio', ['Да', 'Нет', 'Есть права'])
    expectOptions(ACCOMMODATION_QUESTION, 'checkbox', [
      'Гостиница',
      'Гостевой домик со всеми удобствами',
      'Гостевой домик, пенка и спальник свои',
      'Палатка',
      'Я самый неприхотливый на свете человек',
    ])
    expectOptions(BINOCULARS_QUESTION, 'radio', ['Да', 'Нет'])
    expectOptions(HOMEWORK_QUESTION, 'radio', ['Да', 'Нет'])
  })

  it('has no «Имя и фамилия латиницей» field (SC17)', () => {
    renderModal()
    expect(screen.queryByLabelText('Имя и фамилия латиницей')).toBeNull()
    expect(screen.queryByText('Имя и фамилия латиницей')).toBeNull()
  })

  it('has no maxlength, so pasted text is never cut silently', () => {
    renderModal()
    for (const [label] of BIRDID_TEXT_QUESTIONS) {
      expect(field(label)).not.toHaveAttribute('maxlength')
    }
  })
})

describe('BirdIdApplicationModal — every question is marked required (SC18)', () => {
  it.each(BIRDID_TEXT_QUESTIONS)('«%s» is required', (label) => {
    renderModal()
    expect(field(label)).toBeRequired()
  })

  it.each([CAR_QUESTION, BINOCULARS_QUESTION, HOMEWORK_QUESTION])('every option of «%s» is required', (question) => {
    renderModal()
    for (const radio of within(group(question)).getAllByRole('radio')) expect(radio).toBeRequired()
  })

  it('the accommodation group says at least one option is needed', () => {
    renderModal()
    expect(group(ACCOMMODATION_QUESTION)).toHaveAccessibleDescription('Выберите хотя бы один вариант')
    expect(within(group(ACCOMMODATION_QUESTION)).getByText('Выберите хотя бы один вариант')).toBeVisible()
  })

  it('the hint stays in the description next to the error', () => {
    renderModal()
    submit()
    expect(group(ACCOMMODATION_QUESTION)).toHaveAccessibleDescription(/Выберите хотя бы один вариант.*Обязательный вопрос/)
  })
})

describe('BirdIdApplicationModal — empty submit (SC10)', () => {
  it('marks all 16 questions and consent, sends nothing, and focuses the first question', () => {
    renderModal()
    submit()
    expect(screen.getAllByText(REQUIRED)).toHaveLength(16)
    expect(screen.getByText(CONTACT_FORM_LABELS.consentRequired)).toBeInTheDocument()
    expect(submitContactRequest).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(field('Имейл адреса'))
  })

  it('a whitespace-only answer counts as empty', () => {
    renderModal()
    fillValid()
    fireEvent.change(field('Профессия'), { target: { value: '   ' } })
    submit()
    expect(screen.getAllByText(REQUIRED)).toHaveLength(1)
    expect(field('Профессия')).toHaveAttribute('aria-invalid', 'true')
    expect(document.activeElement).toBe(field('Профессия'))
    expect(submitContactRequest).not.toHaveBeenCalled()
  })

  it('a question with no option picked is marked required', () => {
    renderModal()
    fillValid()
    pick(ACCOMMODATION_QUESTION, 'Палатка')
    pick(ACCOMMODATION_QUESTION, 'Гостиница')
    submit()
    expect(within(group(ACCOMMODATION_QUESTION)).getByText(REQUIRED)).toBeInTheDocument()
    expect(submitContactRequest).not.toHaveBeenCalled()
  })
})

describe('BirdIdApplicationModal — format errors', () => {
  it.each([
    ['Мобильный телефон', 'позвоните мне', 'Проверьте номер телефона'],
    ['Дата рождения', '2999-01-01', 'Укажите дату в прошлом'],
    ['Имейл адреса', 'not-an-email', AUTH_ERRORS.emailInvalid],
  ] as const)('«%s» = %s → «%s»', (label, value, message) => {
    renderModal()
    fillValid()
    fireEvent.change(field(label), { target: { value } })
    submit()
    expect(field(label)).toHaveAttribute('aria-invalid', 'true')
    expect(field(label)).toHaveAccessibleDescription(message)
    expect(submitContactRequest).not.toHaveBeenCalled()
  })

  it('over-long text stays in the field with a «too long» error', () => {
    renderModal()
    fillValid()
    fireEvent.change(field('Профессия'), { target: { value: 'а'.repeat(201) } })
    submit()
    expect(field('Профессия').value).toHaveLength(201)
    expect(field('Профессия')).toHaveAccessibleDescription(CONTACT_FORM_LABELS.tooLong('200 символов'))
    expect(submitContactRequest).not.toHaveBeenCalled()
  })
})

describe('BirdIdApplicationModal — valid submit (SC11)', () => {
  it('sends type BIRDID with the 16 answers and no message', async () => {
    vi.mocked(submitContactRequest).mockResolvedValueOnce({ id: 'r1' })
    renderModal()
    fillValid()
    submit()
    await screen.findByText(OPEN_SUCCESS)
    expect(submitContactRequest).toHaveBeenCalledTimes(1)
    const payload = vi.mocked(submitContactRequest).mock.calls[0][0]
    expect(payload).toEqual(expect.objectContaining({ type: 'BIRDID', ...VALID_BIRDID_APPLICATION, accommodation: expect.any(Array) }))
    expect([...(payload as { accommodation: string[] }).accommodation].sort()).toEqual(['HOTEL', 'TENT'])
    expect(payload).not.toHaveProperty('message')
  })

  it('shows the waitlist success text while registration is closed', async () => {
    vi.mocked(submitContactRequest).mockResolvedValueOnce({ id: 'r1' })
    renderModal(false)
    fillValid()
    submit()
    expect(await screen.findByText(CLOSED_SUCCESS)).toBeInTheDocument()
    expect(screen.queryByText(OPEN_SUCCESS)).toBeNull()
  })

  it('unticking an accommodation option removes it from the payload', async () => {
    vi.mocked(submitContactRequest).mockResolvedValueOnce({ id: 'r1' })
    renderModal()
    fillValid()
    pick(ACCOMMODATION_QUESTION, 'Гостиница')
    submit()
    await screen.findByText(OPEN_SUCCESS)
    expect(vi.mocked(submitContactRequest).mock.calls[0][0]).toEqual(expect.objectContaining({ accommodation: ['TENT'] }))
  })
})

describe('BirdIdApplicationModal — server answers (SC12)', () => {
  const rateLimited = (retryAfterSeconds: string) =>
    Object.assign(new Error('Too many requests'), {
      isAxiosError: true,
      response: { status: 429, headers: { 'retry-after': retryAfterSeconds } },
    })

  it('429 → the rate-limit state with minutes from Retry-After', async () => {
    vi.mocked(submitContactRequest).mockRejectedValueOnce(rateLimited('120'))
    renderModal()
    fillValid()
    submit()
    expect(await screen.findByText(CONTACT_FORM_LABELS.rateLimitText('2 минуты'))).toBeInTheDocument()
  })

  it('any other error → the server error, answers kept', async () => {
    vi.mocked(submitContactRequest).mockRejectedValueOnce(new Error('boom'))
    renderModal()
    fillValid()
    submit()
    expect(await screen.findByText(CONTACT_FORM_LABELS.serverError)).toBeInTheDocument()
    expect(field('Профессия').value).toBe(VALID_BIRDID_APPLICATION.profession)
  })
})

describe('BirdIdApplicationModal — signed in (SC13)', () => {
  it('prefills ФИО and email from the session', () => {
    sessionMock.current = { user: { name: 'Анна Иванова', email: 'anna@example.com' } }
    renderModal()
    expect(field('ФИО').value).toBe('Анна Иванова')
    expect(field('Имейл адреса').value).toBe('anna@example.com')
  })

  it('signed out → both are empty', () => {
    renderModal()
    expect(field('ФИО').value).toBe('')
    expect(field('Имейл адреса').value).toBe('')
  })
})
