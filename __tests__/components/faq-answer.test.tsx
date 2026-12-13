import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { FaqAnswer } from '@/components/faq/FaqAnswer'

// admin-faq SC20–SC24: limited, XSS-safe markdown in FAQ answers.

const renderAnswer = (text: string) => render(<FaqAnswer text={text} />).container

describe('FaqAnswer — supported markdown (SC20)', () => {
  it('renders bold and italic', () => {
    const c = renderAnswer('Это **важно** и *тонко*')
    expect(c.querySelector('strong')?.textContent).toBe('важно')
    expect(c.querySelector('em')?.textContent).toBe('тонко')
  })

  it('renders bulleted and numbered lists', () => {
    const c = renderAnswer('- один\n- два\n\n1. первый\n2. второй')
    expect(c.querySelectorAll('ul > li')).toHaveLength(2)
    expect(c.querySelectorAll('ol > li')).toHaveLength(2)
  })

  it('renders paragraphs and single line breaks', () => {
    const c = renderAnswer('Первый абзац\nвторая строка\n\nВторой абзац')
    expect(c.querySelectorAll('p')).toHaveLength(2)
    expect(c.querySelectorAll('br')).toHaveLength(1)
  })
})

describe('FaqAnswer — no raw HTML (SC21)', () => {
  it('drops <script> and <img onerror>', () => {
    const c = renderAnswer('Текст <script>alert(1)</script> и <img src=x onerror="alert(1)">')
    expect(c.querySelector('script')).toBeNull()
    expect(c.querySelector('img')).toBeNull()
    expect(c.innerHTML).not.toContain('onerror')
  })
})

describe('FaqAnswer — link schemes (SC22, SC23)', () => {
  it.each(['javascript:alert(1)', 'data:text/html,<b>x</b>', 'vbscript:msgbox(1)'])(
    '[x](%s) renders no link with that href',
    (href) => {
      const c = renderAnswer(`[x](${href})`)
      for (const a of c.querySelectorAll('a')) {
        expect(a.getAttribute('href') ?? '').not.toMatch(/^(javascript|data|vbscript):/i)
      }
      expect(c.textContent).toContain('x')
    },
  )

  it('https links open in a new tab with rel="noopener noreferrer"', () => {
    const a = renderAnswer('[сайт](https://example.com)').querySelector('a')
    expect(a).toHaveAttribute('href', 'https://example.com')
    expect(a).toHaveAttribute('target', '_blank')
    expect(a).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('http links are allowed too', () => {
    expect(renderAnswer('[x](http://example.com)').querySelector('a')).toHaveAttribute('href', 'http://example.com')
  })

  it.each(['mailto:hi@example.com', 'tg://resolve?domain=birds', 'tel:+79990000000'])(
    '%s renders a link without target',
    (href) => {
      const a = renderAnswer(`[x](${href})`).querySelector('a')
      expect(a).toHaveAttribute('href', href)
      expect(a).not.toHaveAttribute('target')
    },
  )
})

describe('FaqAnswer — unsupported markup (SC24)', () => {
  it('does not render headings or images as elements', () => {
    const c = renderAnswer('# Заголовок\n\n![птица](https://example.com/bird.jpg)')
    expect(c.querySelector('h1, h2, h3, h4, h5, h6')).toBeNull()
    expect(c.querySelector('img')).toBeNull()
    expect(c.textContent).toContain('Заголовок')
  })
})
