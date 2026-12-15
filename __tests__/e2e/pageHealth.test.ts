import { describe, it, expect } from 'vitest'
import { isAllowedThirdParty, isThirdParty, stubResponseFor } from '@/e2e/support/pageHealth'

// e2e-p2 SC12: the page-health rule. Third parties are answered locally (never sent) only when they
// are on the exact allowlist; anything else counts as a problem, so the zero-error rule can stay strict.

const BASE = 'http://localhost:3100'

describe('isThirdParty', () => {
  it('treats the app origin as first party, whatever the path', () => {
    expect(isThirdParty(`${BASE}/_next/static/chunk.js`, BASE)).toBe(false)
    expect(isThirdParty(`${BASE}/_next/image?url=https%3A%2F%2Fstorage.yandexcloud.net%2Fx.jpg&w=640&q=75`, BASE)).toBe(false)
  })

  it('treats another host, port or scheme as third party', () => {
    expect(isThirdParty('https://fonts.googleapis.com/css2?family=Inter', BASE)).toBe(true)
    expect(isThirdParty('http://localhost:3000/', BASE)).toBe(true)
    expect(isThirdParty('https://localhost:3100/', BASE)).toBe(true)
  })

  it('never counts data: or blob: URLs as requests to a third party', () => {
    expect(isThirdParty('data:image/png;base64,AAAA', BASE)).toBe(false)
    expect(isThirdParty('blob:http://localhost:3100/1234', BASE)).toBe(false)
  })
})

describe('isAllowedThirdParty', () => {
  it.each([
    ['https://fonts.googleapis.com/css2?family=Inter:wght@400;700&display=swap', 'stylesheet'],
    ['https://music.yandex.ru/iframe/album/123', 'document'],
    ['https://embed.podcasts.apple.com/ru/podcast/id123', 'document'],
  ])('allows %s as a %s', (url, type) => {
    expect(isAllowedThirdParty(url, type)).toBe(true)
  })

  it.each([
    ['an allowed host with another resource type', 'https://fonts.googleapis.com/x.js', 'script'],
    ['the font files themselves', 'https://fonts.gstatic.com/s/inter/v1/a.woff2', 'font'],
    ['a host the CSP allows but no page loads', 'https://flagcdn.com/ru.svg', 'image'],
    ['an unknown host', 'https://tracker.example/pixel', 'image'],
    ['a lookalike host', 'https://fonts.googleapis.com.evil.example/css', 'stylesheet'],
  ])('rejects %s', (_name, url, type) => {
    expect(isAllowedThirdParty(url, type)).toBe(false)
  })
})

describe('stubResponseFor', () => {
  it('answers a stylesheet with empty CSS, so no font requests follow', () => {
    expect(stubResponseFor('stylesheet')).toEqual({ status: 200, contentType: 'text/css', body: '' })
  })

  it('answers an iframe document with a tiny HTML page', () => {
    const stub = stubResponseFor('document')
    expect(stub.status).toBe(200)
    expect(stub.contentType).toBe('text/html')
    expect(stub.body).toContain('<html')
  })
})
