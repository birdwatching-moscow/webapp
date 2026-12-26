import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'

// request-form-texts: the reworked on-screen texts of the request modals.

vi.mock('@/lib/api/requests', () => ({ submitContactRequest: vi.fn() }))
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null, status: 'unauthenticated' }) }))

import { ContactModal } from '@/components/ContactModal/ContactModal'
import { submitContactRequest } from '@/lib/api/requests'

const PRIVATE_TYPES = ['PRIVATE_WALK', 'PRIVATE_CONSULTATION', 'PRIVATE_LECTURE'] as const

const submit = async () => {
  vi.mocked(submitContactRequest).mockResolvedValueOnce(undefined as never)
  fireEvent.change(screen.getByPlaceholderText('Имя'), { target: { value: 'Анна' } })
  fireEvent.change(screen.getByPlaceholderText('Email'), { target: { value: 'anna@example.com' } })
  fireEvent.change(screen.getByPlaceholderText('Комментарий'), { target: { value: 'Детали' } })
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.submit(screen.getByPlaceholderText('Имя').closest('form') as HTMLFormElement)
  await screen.findByText('Заявка отправлена')
}

describe('form titles name the topic, not «Заявка на …»', () => {
  it.each([
    ['EXPEDITION',           'Экспедиция'],
    ['CERTIFICATE',          'Сертификат'],
    ['PRIVATE_WALK',         'Частная прогулка'],
    ['PRIVATE_CONSULTATION', 'Частная консультация'],
    ['PRIVATE_LECTURE',      'Частная лекция'],
  ] as const)('%s reads «%s» under the window title «Оставить заявку»', (type, title) => {
    render(<ContactModal open onClose={vi.fn()} defaultType={type} />)
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Оставить заявку')).toBeInTheDocument()
    expect(within(dialog).getByText(title)).toBeInTheDocument()
    expect(within(dialog).queryByText(/^Заявка на /)).toBeNull()
  })
})

describe('private forms: the list in the subtitle has a lead-in', () => {
  it.each(PRIVATE_TYPES)('%s starts the list with «Расскажите в сообщении:»', (type) => {
    render(<ContactModal open onClose={vi.fn()} defaultType={type} />)
    const lead = screen.getByText('Расскажите в сообщении:')
    const list = screen.getByRole('list')
    expect(lead.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('the walk list puts a comma after «желаемое время начала»', () => {
    render(<ContactModal open onClose={vi.fn()} defaultType="PRIVATE_WALK" />)
    expect(screen.getByText('желаемое время начала,')).toBeInTheDocument()
  })
})

describe('private forms: the reply time is «в течение 24 часов»', () => {
  it.each([
    ['PRIVATE_WALK', 'Спасибо, что написали. Мы ответим в течение 24 часов: проверим, есть ли свободный гид на ваши даты и место, а если нет — предложим другие варианты.'],
    ['PRIVATE_CONSULTATION', 'Спасибо, что написали. Мы ответим в течение 24 часов, чтобы обсудить задачу и формат консультации.'],
    ['PRIVATE_LECTURE', 'Спасибо, что написали. Мы ответим в течение 24 часов, чтобы обсудить тему, формат и дату лекции.'],
  ] as const)('%s shows its reworded text after sending', async (type, text) => {
    render(<ContactModal open onClose={vi.fn()} defaultType={type} />)
    await submit()
    expect(screen.getByText(text)).toBeInTheDocument()
    expect(screen.queryByText(/в течение дня/)).toBeNull()
  })
})

describe('private walk: the lead-time note uses dashes', () => {
  it('reads «а в апреле–июне — за 2–3 недели»', () => {
    render(<ContactModal open onClose={vi.fn()} defaultType="PRIVATE_WALK" />)
    expect(screen.getByText(
      'Желательно дать нам вводные данные для вашей прогулки за неделю до нужной даты, а в апреле–июне — за 2–3 недели, так как график у гидов плотный.',
    )).toBeInTheDocument()
  })
})
