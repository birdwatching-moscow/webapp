import { describe, it, expect, vi, afterEach } from 'vitest'

// Deploys build into a separate folder (NEXT_DIST_DIR) and swap it in, so the running site
// never serves from a half-written .next.

async function loadConfig() {
  vi.resetModules()
  return (await import('@/next.config')).default
}

afterEach(() => {
  delete process.env.NEXT_DIST_DIR
})

describe('next.config distDir', () => {
  it('uses .next by default (next dev / next start)', async () => {
    delete process.env.NEXT_DIST_DIR
    expect((await loadConfig()).distDir ?? '.next').toBe('.next')
  })

  it('uses NEXT_DIST_DIR when set (deploy build)', async () => {
    process.env.NEXT_DIST_DIR = '.next-build'
    expect((await loadConfig()).distDir).toBe('.next-build')
  })
})
