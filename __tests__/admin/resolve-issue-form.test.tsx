import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'

const { resolveMock } = vi.hoisted(() => ({ resolveMock: vi.fn() }))
vi.mock('@/app/admin/orders/_actions', () => ({ resolvePaymentIssue: resolveMock }))

import { ResolveIssueForm } from '@/app/admin/orders/[id]/ResolveIssueForm'

const UUID = '3f2b8c1e-aaaa-4bbb-8ccc-1234567890ab'
const LABEL = 'Что сделано (комментарий)'
const BUTTON = 'Отметить решённым'

const type = (text: string) => fireEvent.change(screen.getByRole('textbox', { name: LABEL }), { target: { value: text } })
const submit = async () => {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: BUTTON })) })
}

beforeEach(() => {
  vi.clearAllMocks()
  resolveMock.mockResolvedValue({ ok: true })
})

describe('ResolveIssueForm (resolve-payment-issues SC-15)', () => {
  it('submits the order id and the comment once', async () => {
    render(<ResolveIssueForm orderId={UUID} />)
    type('Вернули деньги')
    await submit()
    expect(resolveMock).toHaveBeenCalledTimes(1)
    const formData = resolveMock.mock.calls[0][1] as FormData
    expect(formData.get('orderId')).toBe(UUID)
    expect(formData.get('comment')).toBe('Вернули деньги')
  })

  it('is disabled and reads «Сохраняем…» while saving', async () => {
    resolveMock.mockReturnValue(new Promise(() => {}))
    render(<ResolveIssueForm orderId={UUID} />)
    type('Вернули деньги')
    await submit()
    expect(screen.getByRole('button', { name: 'Сохраняем…' })).toBeDisabled()
  })

  it('shows an error as an alert and keeps the typed comment', async () => {
    resolveMock.mockResolvedValue({ ok: false, error: 'Уже отмечено решённым' })
    render(<ResolveIssueForm orderId={UUID} />)
    type('Вернули деньги')
    await submit()
    expect(screen.getByRole('alert')).toHaveTextContent('Уже отмечено решённым')
    expect(screen.getByRole('textbox', { name: LABEL })).toHaveValue('Вернули деньги')
  })

  it('explains that refunds happen in Robokassa (robokassa-payment SC45)', () => {
    render(<ResolveIssueForm orderId={UUID} />)
    expect(screen.getByText(/Возврат денег делается в личном кабинете Robokassa/)).toBeInTheDocument()
  })
})

// Checked in the browser first: an empty or spaces-only comment used to go to the server (a delay, then the error),
// and an empty one showed the browser's English «Please fill out this field» instead of the red text.
describe('ResolveIssueForm: comment checked before saving', () => {
  const EMPTY = 'Напишите, что сделано'

  it('an empty comment shows the red error at once and does not call the server', async () => {
    render(<ResolveIssueForm orderId={UUID} />)
    await submit()
    expect(resolveMock).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(EMPTY)
  })

  it('spaces and line breaks only count as empty', async () => {
    render(<ResolveIssueForm orderId={UUID} />)
    type('   \n  ')
    await submit()
    expect(resolveMock).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(EMPTY)
  })

  it('the browser does not validate the form itself (no English popup)', () => {
    const { container } = render(<ResolveIssueForm orderId={UUID} />)
    expect(container.querySelector('form')).toHaveAttribute('novalidate')
    const comment = screen.getByRole('textbox', { name: LABEL })
    expect(comment).not.toHaveAttribute('required')
    expect(comment).toHaveAttribute('aria-required', 'true')
  })

  it('the field is marked invalid and points to the error', async () => {
    render(<ResolveIssueForm orderId={UUID} />)
    await submit()
    const comment = screen.getByRole('textbox', { name: LABEL })
    expect(comment).toHaveAttribute('aria-invalid', 'true')
    expect(comment).toHaveAccessibleDescription(expect.stringContaining(EMPTY))
  })

  it('typing clears the error', async () => {
    render(<ResolveIssueForm orderId={UUID} />)
    await submit()
    type('Вернули')
    expect(screen.queryByText(EMPTY)).toBeNull()
  })

  it('sends the comment without leading and trailing spaces', async () => {
    render(<ResolveIssueForm orderId={UUID} />)
    type('   Вернули деньги  ')
    await submit()
    expect((resolveMock.mock.calls[0][1] as FormData).get('comment')).toBe('Вернули деньги')
  })
})
