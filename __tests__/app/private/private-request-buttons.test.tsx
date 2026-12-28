import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

// private-request-types SC6: each private page opens the form of its own request type.

vi.mock('@/components/ContactModal/ContactModal', () => ({
  ContactModal: ({ open, defaultType }: { open: boolean; defaultType?: string }) =>
    open ? <div role="dialog" data-type={defaultType} /> : null,
}))

import PrivateConsultationsPage from '@/app/(site)/private-consultations/page'
import PrivateLecturesPage from '@/app/(site)/private-lectures/page'

describe('private pages open the matching request form', () => {
  const PAGES = { '/private-consultations': PrivateConsultationsPage, '/private-lectures': PrivateLecturesPage }

  it.each([
    ['/private-consultations', 'PRIVATE_CONSULTATION'],
    ['/private-lectures', 'PRIVATE_LECTURE'],
  ] as const)('%s → %s', (path, type) => {
    const Page = PAGES[path]
    render(<Page />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Оставить заявку' })[0])
    expect(screen.getByRole('dialog')).toHaveAttribute('data-type', type)
  })
})
