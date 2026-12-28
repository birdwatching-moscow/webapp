// @vitest-environment node
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

// Spec: dev/specs/prod-db-backups/spec.md — SC23 (docs).

const ROOT = path.resolve(__dirname, '../..')
const RUNBOOK = path.join(ROOT, 'dev/runbooks/restore-db.md')
const INFRA = path.join(ROOT, 'dev/infrastructure.md')

describe('SC23: backup docs', () => {
  it('restore runbook exists with decrypt, unpack, load and verify steps', () => {
    expect(fs.existsSync(RUNBOOK)).toBe(true)
    const text = fs.readFileSync(RUNBOOK, 'utf8')
    expect(text).toContain('age -d -i')
    expect(text).toContain('gunzip')
    expect(text).toContain('psql')
    expect(text.toLowerCase()).toMatch(/row count|count\(\*\)/)
  })

  it('infrastructure.md has the 3-hourly crontab line and heartbeat, and no pending notes', () => {
    const text = fs.readFileSync(INFRA, 'utf8')
    expect(text).toMatch(/^30 \*\/3 \* \* \* .*backup-prod-db\.sh/m)
    expect(text).toMatch(/\|\s*`db-backup-prod`\s*\|\s*3 h \/ 1 h\s*\|/)
    expect(text).not.toContain('not yet implemented')
    expect(text).not.toContain('Still to do in code')
  })
})
