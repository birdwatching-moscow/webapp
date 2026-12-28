import { describe, it, expect } from 'vitest'
import { markdownToPlainText } from '@/utils/markdownToPlainText'

// seo-part-9, SC6: FAQ answers (limited markdown) as plain text for JSON-LD.

describe('markdownToPlainText', () => {
  it('passes plain text through unchanged', () => {
    expect(markdownToPlainText('Через форму на сайте.')).toBe('Через форму на сайте.')
  })

  it('keeps the text of a link and drops the URL', () => {
    expect(markdownToPlainText('Пишите в [Telegram](https://t.me/birdwatching_moscow).')).toBe('Пишите в Telegram.')
  })

  it('turns an answer that is only a link into its text', () => {
    expect(markdownToPlainText('[Подборка биноклей](https://example.com)')).toBe('Подборка биноклей')
  })

  it.each([
    ['Не более **15** человек.', 'Не более 15 человек.'],
    ['Не более __15__ человек.', 'Не более 15 человек.'],
    ['Берите *тёплую* одежду.', 'Берите тёплую одежду.'],
    ['Берите _тёплую_ одежду.', 'Берите тёплую одежду.'],
  ])('drops emphasis marks: %j', (input, expected) => {
    expect(markdownToPlainText(input)).toBe(expected)
  })

  it('keeps underscores inside words', () => {
    expect(markdownToPlainText('Канал birdwatching_moscow в Telegram')).toBe('Канал birdwatching_moscow в Telegram')
  })

  it('drops list markers and keeps one item per line', () => {
    expect(markdownToPlainText('Возьмите:\n- бинокль\n* термос\n1. перчатки\n2. шапку')).toBe(
      'Возьмите:\nбинокль\nтермос\nперчатки\nшапку',
    )
  })

  it('keeps line breaks between paragraphs', () => {
    expect(markdownToPlainText('Первый абзац.\n\nВторой абзац.')).toBe('Первый абзац.\n\nВторой абзац.')
  })

  it('trims surrounding whitespace', () => {
    expect(markdownToPlainText('  Ответ.  \n')).toBe('Ответ.')
  })
})
