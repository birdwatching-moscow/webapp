import { test, expect } from '../../fixtures'

// SC17: the key public pages render.

const PAGES = ['/', '/walks', '/expeditions'] as const

test.describe('Public pages', () => {
  for (const path of PAGES) {
    test(`${path} returns 200 HTML`, async ({ request }) => {
      const res = await request.get(path)
      expect(res.status()).toBe(200)
      expect(res.headers()['content-type']).toContain('text/html')
    })
  }
})
