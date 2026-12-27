import { describe, it, expect } from 'vitest'
import { normalizeGalleryItem, galleryCaption } from '@/utils/galleryItem'

describe('normalizeGalleryItem', () => {
  it('keeps the new { url, species, author } shape', () => {
    expect(normalizeGalleryItem({ url: '/a.jpg', species: 'Зимородок', author: 'Иван Петров' }))
      .toEqual({ url: '/a.jpg', species: 'Зимородок', author: 'Иван Петров' })
  })

  it('reads a legacy { url, info } entry: info goes to species, author stays empty', () => {
    expect(normalizeGalleryItem({ url: '/a.jpg', info: 'Зимородок, фото Ивана' }))
      .toEqual({ url: '/a.jpg', species: 'Зимородок, фото Ивана', author: '' })
  })

  it('prefers species over a leftover info field', () => {
    expect(normalizeGalleryItem({ url: '/a.jpg', species: 'Зимородок', author: '', info: 'старое' }))
      .toEqual({ url: '/a.jpg', species: 'Зимородок', author: '' })
  })

  it('turns missing or non-string fields into empty strings', () => {
    expect(normalizeGalleryItem({ url: 42 })).toEqual({ url: '', species: '', author: '' })
    expect(normalizeGalleryItem(null)).toEqual({ url: '', species: '', author: '' })
    expect(normalizeGalleryItem('junk')).toEqual({ url: '', species: '', author: '' })
  })
})

describe('galleryCaption', () => {
  it('shows species and photographer', () => {
    expect(galleryCaption({ url: '', species: 'Зимородок', author: 'Иван Петров' }))
      .toBe('Зимородок · Фото: Иван Петров')
  })

  it('shows only the species when there is no photographer (legacy entries)', () => {
    expect(galleryCaption({ url: '', species: 'Зимородок, фото Ивана', author: '' }))
      .toBe('Зимородок, фото Ивана')
  })

  it('shows only the photographer when there is no species', () => {
    expect(galleryCaption({ url: '', species: '', author: 'Иван Петров' })).toBe('Фото: Иван Петров')
  })

  it('trims whitespace around both parts', () => {
    expect(galleryCaption({ url: '', species: ' Зимородок ', author: ' Иван ' })).toBe('Зимородок · Фото: Иван')
  })
})
