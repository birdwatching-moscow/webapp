import { test, expect } from '../../fixtures'
import { SiteFooter } from '../../pages/SiteFooter'
import { SiteHeader } from '../../pages/SiteHeader'

// e2e-p2 SC4: every internal header and footer link works. External and mailto links are only checked
// for their shape: the test never requests or opens them. Desktop, guest.

const MAILTO = /^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/

test('every internal header and footer link answers 200', async ({ page, request }) => {
  await page.goto('/')
  const header = new SiteHeader(page)
  const footer = new SiteFooter(page)

  // The guest CTA renders once the session has loaded
  await expect(header.desktopNav.getByRole('link', { name: 'Войти', exact: true })).toBeVisible()
  for (const label of [...SiteHeader.NAV_LABELS, 'Войти']) {
    await expect(header.desktopNav.getByRole('link', { name: label, exact: true }), label).toBeVisible()
  }
  await expect(header.root.locator('a[href="/"]').first()).toBeVisible()
  for (const label of SiteFooter.INTERNAL_LABELS) {
    await expect(footer.root.getByRole('link', { name: label, exact: true }), label).toBeVisible()
  }

  const internalHrefs = (root: typeof header.root) =>
    root.locator('a[href^="/"]').evaluateAll((links) => links.map((a) => a.getAttribute('href') ?? ''))
  const hrefs = [...(await internalHrefs(header.root)), ...(await internalHrefs(footer.root))]
  const paths = [...new Set(hrefs.map((href) => new URL(href, 'http://x').pathname))].sort()
  expect(paths).toEqual(
    expect.arrayContaining(['/', '/walks', '/expeditions', '/private', '/book', '/about', '/login', '/faq', '/certificates', '/birdid', '/oferta']),
  )

  for (const path of paths) {
    const res = await request.get(path)
    expect(res.status(), `${path} answers 200`).toBe(200)
  }
})

test('contact links are well-formed and open safely, without being requested', async ({ page }) => {
  const external: string[] = []
  page.on('request', (req) => {
    const host = new URL(req.url()).hostname
    if (['vk.ru', 't.me'].includes(host)) external.push(req.url())
  })
  await page.goto('/')
  const footer = new SiteFooter(page)

  await expect(footer.mailLink).toHaveAttribute('href', MAILTO)

  const links = await footer.externalLinks.all()
  expect(links.length).toBeGreaterThanOrEqual(2)
  for (const link of links) {
    const href = (await link.getAttribute('href')) ?? ''
    expect(new URL(href).protocol, href).toBe('https:')
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', /noopener/)
  }

  expect(external, 'external links are never requested').toEqual([])
})
