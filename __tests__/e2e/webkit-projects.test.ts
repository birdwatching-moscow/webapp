// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { devices } from '@playwright/test'

// Vite sets BASE_URL to its base path ('/'); the config reads it as the app URL. Use the local target.
vi.hoisted(() => { process.env.BASE_URL = 'http://localhost:3000' })
const { default: config } = await import('@/playwright.config')

// e2e-p4-webkit SC1: Safari and iPhone coverage reuses existing specs through testMatch, in WebKit,
// and never reaches the projects that write data or the staging smoke run.

type Project = NonNullable<typeof config.projects>[number]

const WEBKIT_PROJECTS = ['safari-desktop', 'iphone', 'iphone-purchase', 'iphone-auth']
/** Spec folders that stay Chromium only (no engine-specific risk found). */
const CHROMIUM_ONLY_DIRS = ['api', 'admin', 'admin-edit', 'forms', 'pages', 'a11y', 'auth-edge']

const projects = config.projects ?? []
const byName = (name: string): Project => {
  const project = projects.find(p => p.name === name)
  expect(project, name).toBeDefined()
  return project!
}

/** Does the project's testMatch pick this spec path (as Playwright sees it, with forward slashes)? */
const matches = (project: Project, path: string): boolean => {
  const patterns = [project.testMatch].flat().filter((p): p is RegExp => p instanceof RegExp)
  return patterns.some(re => re.test(path))
}

const spec = (dir: string, file: string) => `C:/repo/e2e/tests/${dir}/${file}`

describe('Playwright devices', () => {
  it.each(['iPhone 13', 'Desktop Safari'])('%s exists and is WebKit', (name) => {
    expect(devices[name]?.defaultBrowserType).toBe('webkit')
  })
})

describe('WebKit projects', () => {
  it('are the four new ones, each in WebKit', () => {
    const webkit = projects.filter(p => p.use?.defaultBrowserType === 'webkit').map(p => p.name)
    expect(webkit.sort()).toEqual([...WEBKIT_PROJECTS].sort())
  })

  it('safari-desktop runs only the three read-only smoke specs, on Desktop Safari', () => {
    const project = byName('safari-desktop')
    expect(project.use?.userAgent).toBe(devices['Desktop Safari'].userAgent)
    for (const file of ['public-pages.spec.ts', 'site-links.spec.ts', 'cookie-banner.spec.ts']) {
      expect(matches(project, spec('smoke', file)), file).toBe(true)
    }
    for (const file of ['auth-pages.spec.ts', 'expeditions.spec.ts', 'pages.spec.ts', 'payments-stub.spec.ts']) {
      expect(matches(project, spec('smoke', file)), file).toBe(false)
    }
  })

  it('iphone runs public-pages, the cookie banner and every mobile spec on iPhone 13, banner pre-accepted', () => {
    const project = byName('iphone')
    expect(project.use?.userAgent).toBe(devices['iPhone 13'].userAgent)
    expect(project.use?.isMobile).toBe(true)
    expect((project.use as { cookieConsent?: string }).cookieConsent).toBe('accepted')
    expect(project.dependencies).toContain('setup')
    for (const path of [spec('smoke', 'public-pages.spec.ts'), spec('smoke', 'cookie-banner.spec.ts'), spec('mobile', 'layout.spec.ts'), spec('mobile', 'header-menu.spec.ts'), spec('mobile', 'checkout.spec.ts'), spec('mobile', 'contact-modal.spec.ts')]) {
      expect(matches(project, path), path).toBe(true)
    }
    // The desktop nav is hidden at phone width by design; mobile/header-menu covers the phone links
    expect(matches(project, spec('smoke', 'site-links.spec.ts'))).toBe(false)
  })

  it('iphone-purchase buys on iPhone 13 after the desktop purchase project, one test at a time, with its own IP', () => {
    const project = byName('iphone-purchase')
    expect(project.use?.userAgent).toBe(devices['iPhone 13'].userAgent)
    expect(matches(project, spec('purchase', 'purchase.spec.ts'))).toBe(true)
    for (const file of ['decline.spec.ts', 'profile.spec.ts', 'sold-out.spec.ts', 'ticket-page.spec.ts']) {
      expect(matches(project, spec('purchase', file)), file).toBe(false)
    }
    expect(project.dependencies).toEqual(expect.arrayContaining(['setup', 'purchase']))
    expect(project.fullyParallel).toBe(false)
    expect((project.use as { isolateIp?: boolean }).isolateIp).toBe(true)
    expect(project.use?.storageState).toBe(byName('purchase').use?.storageState)
  })

  it('iphone-auth runs the code login and the OTP input checks as a guest, with its own IP', () => {
    const project = byName('iphone-auth')
    expect(project.use?.userAgent).toBe(devices['iPhone 13'].userAgent)
    expect(matches(project, spec('auth', 'code-login.spec.ts'))).toBe(true)
    expect(matches(project, spec('auth', 'otp-input.spec.ts'))).toBe(true)
    for (const file of ['admin-login.spec.ts', 'registration.spec.ts', 'login-screen.spec.ts', 'access-control.spec.ts']) {
      expect(matches(project, spec('auth', file)), file).toBe(false)
    }
    expect(project.use?.storageState).toBeUndefined()
    expect((project.use as { isolateIp?: boolean }).isolateIp).toBe(true)
    expect(project.dependencies).toContain('setup')
  })

  it.each(WEBKIT_PROJECTS)('%s matches no spec folder that stays Chromium only', (name) => {
    const project = byName(name)
    for (const dir of CHROMIUM_ONLY_DIRS) expect(matches(project, spec(dir, 'any.spec.ts')), dir).toBe(false)
  })
})

describe('smoke stays the staging project', () => {
  it('is still Desktop Chrome', () => {
    expect(byName('smoke').use?.userAgent).toBe(devices['Desktop Chrome'].userAgent)
    expect(byName('smoke').use?.defaultBrowserType).toBe('chromium')
  })

  it('is the only project playwright.yml runs', () => {
    const text = readFileSync(join(process.cwd(), '.github', 'workflows', 'playwright.yml'), 'utf8')
    expect(text.match(/--project=[\w-]+/g)).toEqual(['--project=smoke'])
  })
})
