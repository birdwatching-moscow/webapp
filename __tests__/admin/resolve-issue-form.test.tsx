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

  it('explains that refunds happen in ЮKassa', () => {
    render(<ResolveIssueForm orderId={UUID} />)
    expect(screen.getByText(/Возврат денег делается в личном кабинете ЮKassa/)).toBeInTheDocument()
  })
})
