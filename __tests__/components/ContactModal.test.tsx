import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MAX_REQUEST_NAME, MAX_REQUEST_MESSAGE } from '@/lib/validation/requests'
import { MAX_EMAIL } from '@/lib/constants'

vi.mock('@/lib/api/requests', () => ({ submitContactRequest: vi.fn() }))
// The modal prefills name/email from the session; these tests cover a signed-out visitor.
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null, status: 'unauthenticated' }) }))

import { ContactModal } from '@/components/ContactModal/ContactModal'
import { submitContactRequest } from '@/lib/api/requests'

const LEAD_TIME_NOTE =
  'Желательно дать нам вводные данные для вашей прогулки за неделю до нужной даты, а в апреле - июне - за 2-3 недели, так как график у гидов плотный.'

describe('ContactModal — private event lead-time note', () => {
  it('private event form shows the note below the form', () => {
    render(<ContactModal open onClose={vi.fn()} defaultType="PRIVATE_WALK" />)
    const note = screen.getByText(LEAD_TIME_NOTE)
    // Outside the bordered form card, as in Figma 2088:8554
    expect(note.closest('form')).toBeNull()
    expect(screen.getByRole('dialog')).toContainElement(note)
  })

  it.each(['QUESTION', 'EXPEDITION', 'CERTIFICATE'] as const)('%s form has no such note', (type) => {
    render(<ContactModal open onClose={vi.fn()} defaultType={type} />)
    expect(screen.queryByText(LEAD_TIME_NOTE)).toBeNull()
  })
})

describe('ContactModal — no character counters', () => {
  const COUNTER = /\d+ \/ \d+|Максимум \d+ символов/

  it.each(['QUESTION', 'EXPEDITION', 'CERTIFICATE', 'PRIVATE_WALK'] as const)(
    '%s form shows no counter while typing, even at the limit',
    (type) => {
      render(<ContactModal open onClose={vi.fn()} defaultType={type} />)
      fireEvent.change(screen.getByPlaceholderText('Имя'), { target: { value: 'Анна' } })
      fireEvent.change(screen.getByPlaceholderText('Комментарий'), { target: { value: 'Вопрос' } })
      expect(screen.queryByText(COUNTER)).toBeNull()

      fireEvent.change(screen.getByPlaceholderText('Имя'), { target: { value: 'а'.repeat(MAX_REQUEST_NAME) } })
      fireEvent.change(screen.getByPlaceholderText('Комментарий'), { target: { value: 'а'.repeat(MAX_REQUEST_MESSAGE) } })
      expect(screen.queryByText(COUNTER)).toBeNull()
    },
  )

})

describe('ContactModal — over-limit field errors', () => {
  const NAME_TOO_LONG    = 'Максимум 50 символов'
  const MESSAGE_TOO_LONG = 'Максимум 2000 символов'

  const nameInput    = () => screen.getByPlaceholderText('Имя')
  const messageInput = () => screen.getByPlaceholderText('Комментарий')

  const fillValidExceptName = (name: string) => {
    fireEvent.change(nameInput(), { target: { value: name } })
    fireEvent.change(screen.getByPlaceholderText('Email'), { target: { value: 'anna@example.com' } })
    fireEvent.change(messageInput(), { target: { value: 'Вопрос' } })
    fireEvent.click(screen.getByRole('checkbox'))
  }

  it('name limit is 50 characters', () => {
    expect(MAX_REQUEST_NAME).toBe(50)
  })

  it('does not silently cut long text: name and message have no maxlength', () => {
    render(<ContactModal open onClose={vi.fn()} defaultType="QUESTION" />)
    expect(nameInput()).not.toHaveAttribute('maxlength')
    expect(messageInput()).not.toHaveAttribute('maxlength')
    expect(screen.getByPlaceholderText('Email')).not.toHaveAttribute('maxlength')
  })

  describe('email', () => {
    const EMAIL_TOO_LONG = 'Максимум 254 символа'
    const emailInput = () => screen.getByPlaceholderText('Email')
    // Well-formed, so only the length rule can reject it
    const emailOfLength = (length: number) => `${'a'.repeat(length - '@example.ru'.length)}@example.ru`

    it.each(['QUESTION', 'EXPEDITION', 'CERTIFICATE', 'PRIVATE_WALK', 'PRIVATE_CONSULTATION', 'PRIVATE_LECTURE'] as const)(
      '%s form: an email over the limit shows the error and keeps the text',
      (type) => {
        render(<ContactModal open onClose={vi.fn()} defaultType={type} />)
        const tooLong = emailOfLength(MAX_EMAIL + 1)
        fireEvent.change(emailInput(), { target: { value: tooLong } })
        expect(screen.getByText(EMAIL_TOO_LONG)).toBeInTheDocument()
        expect(emailInput()).toHaveValue(tooLong)
      },
    )

    it('the error disappears once the email is trimmed back to the limit', () => {
      render(<ContactModal open onClose={vi.fn()} defaultType="QUESTION" />)
      fireEvent.change(emailInput(), { target: { value: emailOfLength(MAX_EMAIL + 1) } })
      expect(screen.getByText(EMAIL_TOO_LONG)).toBeInTheDocument()
      fireEvent.change(emailInput(), { target: { value: emailOfLength(MAX_EMAIL) } })
      expect(screen.queryByText(EMAIL_TOO_LONG)).toBeNull()
    })

    it('over-limit email blocks submit and shows the error', () => {
      vi.mocked(submitContactRequest).mockClear()
      render(<ContactModal open onClose={vi.fn()} defaultType="QUESTION" />)
      fillValidExceptName('Анна')
      fireEvent.change(emailInput(), { target: { value: emailOfLength(MAX_EMAIL + 1) } })
      fireEvent.submit(nameInput().closest('form') as HTMLFormElement)
      expect(submitContactRequest).not.toHaveBeenCalled()
      expect(screen.getByText(EMAIL_TOO_LONG)).toBeInTheDocument()
    })
  })

  it.each(['QUESTION', 'EXPEDITION', 'CERTIFICATE', 'PRIVATE_WALK', 'PRIVATE_CONSULTATION', 'PRIVATE_LECTURE'] as const)(
    '%s form: a name over the limit shows the error and keeps the text',
    (type) => {
      render(<ContactModal open onClose={vi.fn()} defaultType={type} />)
      const tooLong = 'а'.repeat(MAX_REQUEST_NAME + 1)
      fireEvent.change(nameInput(), { target: { value: tooLong } })
      expect(screen.getByText(NAME_TOO_LONG)).toBeInTheDocument()
      expect(nameInput()).toHaveValue(tooLong)
    },
  )

  it.each(['QUESTION', 'EXPEDITION', 'CERTIFICATE', 'PRIVATE_WALK', 'PRIVATE_CONSULTATION', 'PRIVATE_LECTURE'] as const)(
    '%s form: a message over the limit shows the error and keeps the text',
    (type) => {
      render(<ContactModal open onClose={vi.fn()} defaultType={type} />)
      const tooLong = 'а'.repeat(MAX_REQUEST_MESSAGE + 1)
      fireEvent.change(messageInput(), { target: { value: tooLong } })
      expect(screen.getByText(MESSAGE_TOO_LONG)).toBeInTheDocument()
      expect(messageInput()).toHaveValue(tooLong)
    },
  )

  it('the error disappears once the text is trimmed back to the limit', () => {
    render(<ContactModal open onClose={vi.fn()} defaultType="QUESTION" />)
    fireEvent.change(nameInput(), { target: { value: 'а'.repeat(MAX_REQUEST_NAME + 1) } })
    fireEvent.change(messageInput(), { target: { value: 'а'.repeat(MAX_REQUEST_MESSAGE + 1) } })
    expect(screen.getByText(NAME_TOO_LONG)).toBeInTheDocument()
    expect(screen.getByText(MESSAGE_TOO_LONG)).toBeInTheDocument()
    fireEvent.change(nameInput(), { target: { value: 'а'.repeat(MAX_REQUEST_NAME) } })
    fireEvent.change(messageInput(), { target: { value: 'а'.repeat(MAX_REQUEST_MESSAGE) } })
    expect(screen.queryByText(NAME_TOO_LONG)).toBeNull()
    expect(screen.queryByText(MESSAGE_TOO_LONG)).toBeNull()
  })

  it('over-limit name blocks submit and shows the error', () => {
    vi.mocked(submitContactRequest).mockClear()
    render(<ContactModal open onClose={vi.fn()} defaultType="QUESTION" />)
    fillValidExceptName('а'.repeat(MAX_REQUEST_NAME + 1))
    fireEvent.submit(nameInput().closest('form') as HTMLFormElement)
    expect(submitContactRequest).not.toHaveBeenCalled()
    expect(screen.getByText(NAME_TOO_LONG)).toBeInTheDocument()
  })

  it('over-limit message blocks submit and shows the error', () => {
    vi.mocked(submitContactRequest).mockClear()
    render(<ContactModal open onClose={vi.fn()} defaultType="QUESTION" />)
    fillValidExceptName('Анна')
    fireEvent.change(messageInput(), { target: { value: 'а'.repeat(MAX_REQUEST_MESSAGE + 1) } })
    fireEvent.submit(nameInput().closest('form') as HTMLFormElement)
    expect(submitContactRequest).not.toHaveBeenCalled()
    expect(screen.getByText(MESSAGE_TOO_LONG)).toBeInTheDocument()
  })
})

describe('ContactModal — «Закрыть» button (Figma 2088:8554)', () => {
  // The header ✕ is labelled «Закрыть» too but has no text — match the visible label only
  const closeButton = () => screen.getByText('Закрыть', { selector: 'button' })

  it.each(['QUESTION', 'EXPEDITION', 'CERTIFICATE', 'PRIVATE_WALK'] as const)(
    '%s form shows «Закрыть» under the open form, outside it',
    (type) => {
      render(<ContactModal open onClose={vi.fn()} defaultType={type} />)
      expect(closeButton().closest('form')).toBeNull()
      expect(screen.getByRole('dialog')).toContainElement(closeButton())
    },
  )

  it('clicking «Закрыть» closes the modal', () => {
    const onClose = vi.fn()
    render(<ContactModal open onClose={onClose} defaultType="QUESTION" />)
    fireEvent.click(closeButton())
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('private event: the lead-time note comes before «Закрыть»', () => {
    render(<ContactModal open onClose={vi.fn()} defaultType="PRIVATE_WALK" />)
    const note = screen.getByText(LEAD_TIME_NOTE)
    expect(note.compareDocumentPosition(closeButton()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe('ContactModal — private walk title (private-request-types)', () => {
  it('reads «Заявка на частную прогулку»', () => {
    render(<ContactModal open onClose={vi.fn()} defaultType="PRIVATE_WALK" />)
    expect(screen.getByText('Заявка на частную прогулку')).toBeInTheDocument()
  })
})

describe('ContactModal — rate limit message', () => {
  const rateLimited = (retryAfterSeconds: string) =>
    Object.assign(new Error('Too many requests'), {
      isAxiosError: true,
      response: { status: 429, headers: { 'retry-after': retryAfterSeconds } },
    })

  const submitForm = () => {
    fireEvent.change(screen.getByPlaceholderText('Имя'), { target: { value: 'Анна' } })
    fireEvent.change(screen.getByPlaceholderText('Email'), { target: { value: 'anna@example.com' } })
    fireEvent.change(screen.getByPlaceholderText('Комментарий'), { target: { value: 'Вопрос' } })
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.submit(screen.getByPlaceholderText('Имя').closest('form') as HTMLFormElement)
  }

  it.each([
    ['30', '1 минуту'],
    ['60', '1 минуту'],
    ['180', '3 минуты'],
    ['300', '5 минут'],
    ['600', '10 минут'],
  ])('Retry-After %ss → «через %s»', async (seconds, minutes) => {
    vi.mocked(submitContactRequest).mockRejectedValueOnce(rateLimited(seconds))
    render(<ContactModal open onClose={vi.fn()} defaultType="QUESTION" />)
    submitForm()
    expect(await screen.findByText(`Вы исчерпали лимит обращений на данный момент. Мы сможем принять ваш следующий запрос через ${minutes}.`)).toBeInTheDocument()
  })
})

describe('ContactModal — lecture request form', () => {
  const fillAndSubmit = () => {
    fireEvent.change(screen.getByPlaceholderText('Имя'), { target: { value: 'Анна' } })
    fireEvent.change(screen.getByPlaceholderText('Email'), { target: { value: 'anna@example.com' } })
    fireEvent.change(screen.getByPlaceholderText('Комментарий'), { target: { value: 'Лекция для школы' } })
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.submit(screen.getByPlaceholderText('Имя').closest('form') as HTMLFormElement)
  }

  it('reads «Заявка на лекцию»', () => {
    render(<ContactModal open onClose={vi.fn()} defaultType="PRIVATE_LECTURE" />)
    expect(screen.getByText('Заявка на лекцию')).toBeInTheDocument()
    expect(screen.queryByText('Заявка на частную прогулку')).toBeNull()
  })

  it('asks for lecture details, not walk details', () => {
    render(<ContactModal open onClose={vi.fn()} defaultType="PRIVATE_LECTURE" />)
    expect(screen.getByText('тему лекции или задачу, которую она должна решить.')).toBeInTheDocument()
    expect(screen.queryByText(/натуралистика/)).toBeNull()
    expect(screen.queryByText(LEAD_TIME_NOTE)).toBeNull()
  })

  it('is submitted as a lecture request', async () => {
    vi.mocked(submitContactRequest).mockResolvedValueOnce(undefined as never)
    render(<ContactModal open onClose={vi.fn()} defaultType="PRIVATE_LECTURE" />)
    fillAndSubmit()
    expect(await screen.findByText('Заявка отправлена')).toBeInTheDocument()
    expect(submitContactRequest).toHaveBeenCalledWith(expect.objectContaining({ type: 'PRIVATE_LECTURE' }))
  })
})

// private-request-types SC5
describe('ContactModal — submitted type per private form', () => {
  const fillAndSubmit = () => {
    fireEvent.change(screen.getByPlaceholderText('Имя'), { target: { value: 'Анна' } })
    fireEvent.change(screen.getByPlaceholderText('Email'), { target: { value: 'anna@example.com' } })
    fireEvent.change(screen.getByPlaceholderText('Комментарий'), { target: { value: 'Детали' } })
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.submit(screen.getByPlaceholderText('Имя').closest('form') as HTMLFormElement)
  }

  it.each(['PRIVATE_WALK', 'PRIVATE_CONSULTATION', 'PRIVATE_LECTURE'] as const)('%s form submits its own type', async (type) => {
    vi.mocked(submitContactRequest).mockClear()
    vi.mocked(submitContactRequest).mockResolvedValueOnce(undefined as never)
    render(<ContactModal open onClose={vi.fn()} defaultType={type} />)
    fillAndSubmit()
    expect(await screen.findByText('Заявка отправлена')).toBeInTheDocument()
    expect(submitContactRequest).toHaveBeenCalledWith(expect.objectContaining({ type }))
  })
})

describe('ContactModal — consultation request form', () => {
  it('reads «Заявка на консультацию»', () => {
    render(<ContactModal open onClose={vi.fn()} defaultType="PRIVATE_CONSULTATION" />)
    expect(screen.getByText('Заявка на консультацию')).toBeInTheDocument()
  })

  it('asks for consultation details, not walk details', () => {
    render(<ContactModal open onClose={vi.fn()} defaultType="PRIVATE_CONSULTATION" />)
    expect(screen.getByText('тему или задачу, с которой нужна помощь,')).toBeInTheDocument()
    expect(screen.getByText('сроки, к которым нужен результат,')).toBeInTheDocument()
    expect(screen.getByText('удобный формат: онлайн или встреча.')).toBeInTheDocument()
    expect(screen.queryByText(/натуралистика/)).toBeNull()
    expect(screen.queryByText(LEAD_TIME_NOTE)).toBeNull()
  })
})
