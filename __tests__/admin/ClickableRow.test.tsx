import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

const { pushMock } = vi.hoisted(() => ({ pushMock: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushMock }) }))

import { ClickableRow } from '@/components/admin/ClickableRow'

const renderRow = (extra?: React.ReactNode) =>
  render(
    <table>
      <tbody>
        <ClickableRow href="/admin/users/u1" className="row">
          <td>Анна</td>
          <td>
            <a href="/elsewhere">ссылка</a>
            <button type="button">Заблокировать</button>
            <select aria-label="Роль"><option>USER</option></select>
            {extra}
          </td>
        </ClickableRow>
      </tbody>
    </table>
  )

beforeEach(() => {
  pushMock.mockReset()
})

describe('ClickableRow', () => {
  it('clicking plain cell content opens the href', () => {
    renderRow()
    fireEvent.click(screen.getByText('Анна'))
    expect(pushMock).toHaveBeenCalledWith('/admin/users/u1')
  })

  it.each([
    ['a link', () => screen.getByText('ссылка')],
    ['a button', () => screen.getByRole('button', { name: 'Заблокировать' })],
    ['a select', () => screen.getByRole('combobox', { name: 'Роль' })],
  ])('clicking %s inside the row does not navigate', (_name, target) => {
    renderRow()
    fireEvent.click(target())
    expect(pushMock).not.toHaveBeenCalled()
  })

  it('clicks inside a dialog rendered in the row do not navigate', () => {
    renderRow(<div role="dialog" aria-modal="true"><p>Вы уверены?</p></div>)
    fireEvent.click(screen.getByText('Вы уверены?'))
    expect(pushMock).not.toHaveBeenCalled()
  })

  it('does not navigate while any modal is open (e.g. a click on its backdrop)', () => {
    renderRow(<div data-testid="backdrop"><div role="dialog" aria-modal="true" /></div>)
    fireEvent.click(screen.getByTestId('backdrop'))
    expect(pushMock).not.toHaveBeenCalled()
  })

  it('forwards className to the <tr>', () => {
    renderRow()
    expect(screen.getByText('Анна').closest('tr')).toHaveClass('row')
  })
})
