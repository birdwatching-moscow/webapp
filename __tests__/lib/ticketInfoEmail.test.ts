import { describe, it, expect } from 'vitest'
import { ticketInfoToHtml, ticketInfoToText } from '@/lib/ticketInfoEmail'

describe('ticketInfoToHtml / ticketInfoToText — links (SC8)', () => {
  const input = '[Карта](https://example.com/a?b=1&c=2)'

  it('turns an https markdown link into an escaped <a> in HTML', () => {
    expect(ticketInfoToHtml(input)).toBe('<a href="https://example.com/a?b=1&amp;c=2">Карта</a>')
  })

  it('renders the link as "text (url)" in plain text', () => {
    expect(ticketInfoToText(input)).toBe('Карта (https://example.com/a?b=1&c=2)')
  })

  it('handles http links and several links with surrounding text', () => {
    const html = ticketInfoToHtml('Вход [тут](http://a.ru) или [там](https://b.ru).')
    expect(html).toBe('Вход <a href="http://a.ru">тут</a> или <a href="https://b.ru">там</a>.')
    expect(ticketInfoToText('Вход [тут](http://a.ru).')).toBe('Вход тут (http://a.ru).')
  })
})

describe('unsafe schemes (SC9)', () => {
  it.each([
    '[x](javascript:alert(1))',
    '[x](data:text/html,hi)',
    '[x](/relative/path)',
  ])('%s produces no <a> and stays literal', (input) => {
    const html = ticketInfoToHtml(input)
    expect(html).not.toContain('<a')
    expect(html).toContain('[x](')
    expect(ticketInfoToText(input)).toBe(input)
  })

  it('leaves malformed markup literal and does not throw', () => {
    expect(() => ticketInfoToHtml('[text](')).not.toThrow()
    expect(ticketInfoToHtml('[text](')).toBe('[text](')
  })
})

describe('HTML escaping (SC10)', () => {
  it('escapes HTML in plain text', () => {
    const html = ticketInfoToHtml('<script>alert(1)</script> <b>x</b>')
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<b>')
    expect(html).toContain('&lt;script&gt;')
  })

  it('escapes HTML inside link text', () => {
    const html = ticketInfoToHtml('[<b>жми</b>](https://a.ru)')
    expect(html).toBe('<a href="https://a.ru">&lt;b&gt;жми&lt;/b&gt;</a>')
  })

  it('escapes quotes in href so attributes cannot be broken out of', () => {
    const html = ticketInfoToHtml('[x](https://a.ru/"onmouseover="y)')
    expect(html).not.toContain('"onmouseover="')
  })
})

describe('line breaks (SC11)', () => {
  it('turns newlines into <br> in HTML', () => {
    expect(ticketInfoToHtml('строка 1\nстрока 2')).toBe('строка 1<br>строка 2')
  })

  it('keeps newlines in text', () => {
    expect(ticketInfoToText('строка 1\nстрока 2')).toBe('строка 1\nстрока 2')
  })

  it('normalises CRLF', () => {
    expect(ticketInfoToHtml('a\r\nb')).toBe('a<br>b')
  })
})
