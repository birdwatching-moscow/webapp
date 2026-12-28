import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import type { ComponentProps } from 'react'

// «Будем искать» photos have two fields, «Вид птицы» (the alt text) and «Автор фото».
// Both are required for an ACTIVE expedition's save and before a DRAFT can be published.

const { updateExpeditionMock } = vi.hoisted(() => ({ updateExpeditionMock: vi.fn() }))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => ({ get: () => null }),
}))
vi.mock('@/app/admin/expeditions/_actions', () => ({
  createExpedition: vi.fn(),
  updateExpedition: updateExpeditionMock,
  publishExpedition: vi.fn(),
  cancelExpedition: vi.fn(),
  deleteExpedition: vi.fn(),
  reactivateExpedition: vi.fn(),
  copyExpedition: vi.fn(),
}))

import { ExpeditionEditForm } from '@/app/admin/expeditions/[id]/ExpeditionEditForm'
import { ExpeditionNewForm } from '@/app/admin/expeditions/new/ExpeditionNewForm'

type Props = ComponentProps<typeof ExpeditionEditForm>
type Gallery = Props['expedition']['galleryItems']

const PHOTO = { url: 'https://example.com/g.jpg', species: 'Нерпа', author: 'Мария' }
const GUIDES = [{ id: 1, name: 'Гид' }] as unknown as Props['guides']
const GALLERY_SPECIES_ERROR = 'Вид птицы для каждого фото в «Будем искать»'
const GALLERY_AUTHOR_ERROR = 'Автор фото для каждого фото в «Будем искать»'

const day = (n: number) => ({
  clientId: `day-${n}`,
  dayNumber: n,
  title: `День ${n}`,
  description: 'Едем смотреть птиц',
  photoUrl: `https://example.com/day${n}.jpg`,
  photoCredit: 'Фото: Мария',
})

const expedition = (status: 'ACTIVE' | 'DRAFT', galleryItems: Gallery) => ({
  id: 'exp-1',
  title: 'Байкал',
  description: 'Неделя на Байкале',
  startsAt: '2099-06-01',
  endsAt: '2099-06-02',
  coverPhotoUrl: 'https://example.com/baikal.jpg',
  coverPhotoCredit: 'Фото',
  coverPhotoAlt: 'Кряква на пруду',
  galleryItems,
  checklistItems: [{ title: 'Одежда', text: 'Тёплая' }],
  durationDays: 2,
  aboutTitle: 'О поездке',
  aboutText: 'Ищем нерпу',
  difficulty: 2,
  includedItems: ['Проживание'],
  excludedItems: ['Перелёт'],
  ticketTypes: [{ key: 't1', name: 'Стандартный', priceRub: '100000', capacity: '10', description: '' }],
  totalSpots: 10,
  spotsLeft: 10,
  status,
  guideIds: ['1'],
  days: [day(1), day(2)],
}) as unknown as Props['expedition']

const renderEdit = (status: 'ACTIVE' | 'DRAFT', galleryItems: Gallery) =>
  render(<ExpeditionEditForm expedition={expedition(status, galleryItems)} guides={GUIDES} />)

const gallerySection = () => screen.getByRole('heading', { name: 'Будем искать' }).closest('section') as HTMLElement
const speciesField = () => within(gallerySection()).getByLabelText('Вид птицы') as HTMLInputElement
const authorField = () => within(gallerySection()).getByLabelText('Автор фото') as HTMLInputElement
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
const saveError = () => screen.getByText(/Не заполнены обязательные поля/).textContent ?? ''

beforeEach(() => {
  vi.clearAllMocks()
  window.scrollTo = vi.fn()
  updateExpeditionMock.mockResolvedValue(undefined)
})

describe('expedition edit form — gallery fields', () => {
  it('shows separate «Вид птицы» and «Автор фото» fields for each photo', () => {
    renderEdit('ACTIVE', [PHOTO])
    expect(speciesField().value).toBe('Нерпа')
    expect(authorField().value).toBe('Мария')
  })

  it('marks both fields required on an active expedition', () => {
    renderEdit('ACTIVE', [PHOTO])
    const labels = within(gallerySection()).getAllByText(/^(Вид птицы|Автор фото)$/)
    expect(labels).toHaveLength(2)
    for (const label of labels) expect(label.className).toMatch(/required/)
  })

  it('saves the photo as { url, species, author }', () => {
    renderEdit('ACTIVE', [PHOTO])
    fireEvent.change(authorField(), { target: { value: '  Мария Иванова ' } })
    save()
    expect(updateExpeditionMock).toHaveBeenCalledTimes(1)
    expect(updateExpeditionMock.mock.calls[0][1].galleryItems).toEqual([
      { url: PHOTO.url, species: 'Нерпа', author: 'Мария Иванова' },
    ])
  })

  it.each([
    ['species', { species: '  ' }, GALLERY_SPECIES_ERROR],
    ['photographer', { author: '' }, GALLERY_AUTHOR_ERROR],
  ])('active expedition: a photo without a %s blocks save and names the field', (_label, patch, message) => {
    renderEdit('ACTIVE', [PHOTO, { ...PHOTO, ...patch }])
    fireEvent.change(screen.getByLabelText(/Название/), { target: { value: 'Байкал летом' } })
    save()
    expect(saveError()).toContain(message)
    expect(updateExpeditionMock).not.toHaveBeenCalled()
  })

  it('draft: a photo without a photographer keeps «Опубликовать» disabled', () => {
    renderEdit('DRAFT', [{ ...PHOTO, author: '' }])
    expect(screen.getByRole('button', { name: 'Опубликовать' })).toBeDisabled()
  })

  it('draft: a photo without a species keeps «Опубликовать» disabled', () => {
    renderEdit('DRAFT', [{ ...PHOTO, species: '' }])
    expect(screen.getByRole('button', { name: 'Опубликовать' })).toBeDisabled()
  })

  it('draft: both fields filled lets it be published', () => {
    renderEdit('DRAFT', [PHOTO])
    expect(screen.getByRole('button', { name: 'Опубликовать' })).toBeEnabled()
  })
})

describe('expedition new form — gallery fields', () => {
  it('a new photo slot has «Вид птицы» and «Автор фото» fields', () => {
    render(<ExpeditionNewForm guides={GUIDES} />)
    fireEvent.click(screen.getByRole('button', { name: '+ Добавить фото' }))
    expect(speciesField()).toBeInTheDocument()
    expect(authorField()).toBeInTheDocument()
  })
})
