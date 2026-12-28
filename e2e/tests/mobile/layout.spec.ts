import { test, expect } from '../../fixtures'
import { BUY_WALK, E2E_EXPEDITION } from '../../fixtures/seedData'

// e2e-p2 SC7: nothing on a 360 px screen makes the page scroll sideways. e2e-p4-webkit SC5: the reference is
// the device width, not window.innerWidth: iOS Safari can widen the layout viewport to fit an overflow,
// and then scrollWidth <= innerWidth would hold anyway. Also runs on an iPhone (iphone project).

const PAGES = [
  '/',
  '/walks',
  `/walks/${BUY_WALK.slug}`,
  `/expeditions/${E2E_EXPEDITION.slug}`,
  '/private-parks',
  '/faq',
  '/about',
  '/oferta',
  '/login',
]

for (const path of PAGES) {
  test(`${path} has no horizontal scroll`, async ({ page, health }) => {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
    await health.settle()

    const overflow = await page.evaluate((viewport) => {
      let widest: { selector: string; right: number } | null = null
      for (const el of Array.from(document.body.querySelectorAll('*'))) {
        const right = el.getBoundingClientRect().right
        if (right > viewport + 1 && (!widest || right > widest.right)) {
          const classes = typeof el.className === 'string' ? el.className.split(' ').filter(Boolean).join('.') : ''
          widest = { selector: `${el.tagName.toLowerCase()}${classes ? `.${classes}` : ''}`, right: Math.round(right) }
        }
      }
      return { scrollWidth: document.documentElement.scrollWidth, viewport, widest }
    }, page.viewportSize()!.width)

    expect(
      overflow.scrollWidth,
      `page is ${overflow.scrollWidth}px wide on a ${overflow.viewport}px screen; widest: ${JSON.stringify(overflow.widest)}`,
    ).toBeLessThanOrEqual(overflow.viewport)
  })
}
