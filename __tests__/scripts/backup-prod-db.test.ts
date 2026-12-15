// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'

// Spec: dev/specs/prod-db-backups/spec.md — runs the real script with stub tools.

const SCRIPT = path.resolve(__dirname, '../../scripts/ops/backup-prod-db.sh')
const HEARTBEAT = 'https://uptime.example/api/v1/heartbeat/hb-test'
const TEST_TIMEOUT_MS = 30_000
const AGE_STUB_HEADER = 'AGESTUB\n'
const PG_STUB_OUTPUT = '-- PostgreSQL database dump\nINSERT INTO "User" VALUES (1, \'plain-sql-marker\');\n'
const HOUR_MS = 3_600_000

const SECRETS = {
  dbPassword: 'db-pass-S3cr3t',
  selectelKeyId: 'SELKEYID0001',
  selectelSecret: 'selsecret/with=equals',
  yandexKeyId: 'YCKEYID0002',
  yandexSecret: 'ycsecret+0002',
}

const RECIPIENT = 'age1pq1testrecipientxxxxxxxxxxxxxxxxxxxx'

const BASE_ENV: Record<string, string> = {
  DATABASE_URL: `"postgresql://bm:${SECRETS.dbPassword}@localhost:5432/bm_prod?schema=public"`,
  BACKUP_AGE_RECIPIENT: RECIPIENT,
  SELECTEL_BACKUP_ENDPOINT: 'https://s3.ru-3.storage.selcloud.ru',
  SELECTEL_BACKUP_REGION: 'ru-3',
  SELECTEL_BACKUP_BUCKET: 'bm-db-backups-spb',
  SELECTEL_BACKUP_ACCESS_KEY_ID: SECRETS.selectelKeyId,
  SELECTEL_BACKUP_SECRET_ACCESS_KEY: SECRETS.selectelSecret,
  YANDEX_BACKUP_ENDPOINT: 'https://storage.yandexcloud.net',
  YANDEX_BACKUP_REGION: 'ru-central1',
  YANDEX_BACKUP_BUCKET: 'bm-db-backups-monthly',
  YANDEX_BACKUP_ACCESS_KEY_ID: SECRETS.yandexKeyId,
  YANDEX_BACKUP_SECRET_ACCESS_KEY: SECRETS.yandexSecret,
}
const REQUIRED_VARS = Object.keys(BASE_ENV)

const findShell = (): string | null => {
  if (process.platform !== 'win32') return fs.existsSync('/bin/sh') ? '/bin/sh' : null
  const r = spawnSync('where', ['sh'], { encoding: 'utf8' })
  const first = r.status === 0 ? r.stdout.split(/\r?\n/).find(Boolean) : undefined
  return first ?? null
}
const SHELL = findShell()

/** C:\Users\x → /c/Users/x for Git Bash; unchanged on POSIX. */
const toSh = (p: string): string =>
  process.platform === 'win32' ? p.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, d: string) => `/${d.toLowerCase()}`) : p

/**
 * Shell lines that append one call record to $STUB_LOG. The record is built first and appended
 * with a single write: pg_dump and age run at the same time in the script's pipeline, and
 * line-by-line appends from both used to interleave (CI flake: args landed in the wrong call).
 */
const logCall = (name: string, extra = '') => `rec=$(printf 'CALL ${name}\\n'; for a; do printf 'ARG %s\\n' "$a"; done${extra}; printf 'END')
printf '%s\\n' "$rec" >> "$STUB_LOG"`

const STUBS: Record<string, string> = {
  pg_dump: `#!/bin/sh
${logCall('pg_dump')}
printf '%s' "$STUB_PG_OUTPUT"
[ -n "\${STUB_PG_FAIL:-}" ] && exit 1
exit 0
`,
  age: `#!/bin/sh
${logCall('age')}
[ -n "\${STUB_AGE_FAIL:-}" ] && { cat > /dev/null; exit 1; }
[ -n "\${STUB_AGE_EMPTY:-}" ] && { cat > /dev/null; exit 0; }
if [ -n "\${STUB_AGE_PARTIAL:-}" ]; then printf 'AGESTUB\\npartial'; cat > /dev/null; exit 1; fi
printf 'AGESTUB\\n'
cat
`,
  rclone: `#!/bin/sh
${logCall('rclone', "; env | grep '^RCLONE_CONFIG_' | sort | sed 's/^/ENV /'")}
for a; do
  case "$a" in
    SELECTEL:*) [ "\${STUB_RCLONE_FAIL:-}" = SELECTEL ] && exit 1 ;;
    YANDEX:*) [ "\${STUB_RCLONE_FAIL:-}" = YANDEX ] && exit 1 ;;
  esac
done
exit 0
`,
  curl: `#!/bin/sh
${logCall('curl')}
[ -n "\${STUB_CURL_FAIL:-}" ] && exit 22
exit 0
`,
  // Real date, pinned to STUB_DATE.
  date: `#!/bin/sh
exec /usr/bin/date -d "$STUB_DATE" "$@"
`,
}

type Call = { name: string; args: string[]; env: Record<string, string> }

let tmp: string
let binDir: string
let backupDir: string
let envFile: string
let logFile: string

const writeEnvFile = (vars: Record<string, string>, opts: { crlf?: boolean; extra?: string[] } = {}) => {
  const lines = [...Object.entries(vars).map(([k, v]) => `${k}=${v}`), ...(opts.extra ?? [])]
  fs.writeFileSync(envFile, lines.join(opts.crlf ? '\r\n' : '\n') + (opts.crlf ? '\r\n' : '\n'))
}

type RunOpts = {
  args?: string[]
  date?: string
  stubEnv?: Record<string, string>
  scriptEnv?: Record<string, string>
  shellName?: string
}

const run = (opts: RunOpts = {}) => {
  const args = opts.args ?? [HEARTBEAT]
  const shellName = opts.shellName ?? 'sh'
  const r = spawnSync(
    SHELL as string,
    ['-c', `PATH="$1:$PATH"; export PATH; shift; exec ${shellName} "$@"`, 'harness', toSh(binDir), toSh(SCRIPT), ...args],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        ENV_FILE: toSh(envFile),
        BACKUP_DIR: toSh(backupDir),
        AGE_BIN: toSh(path.join(binDir, 'age')),
        RCLONE_BIN: toSh(path.join(binDir, 'rclone')),
        STUB_LOG: toSh(logFile),
        STUB_DATE: opts.date ?? '2026-12-14T03:30:07Z',
        STUB_PG_OUTPUT: PG_STUB_OUTPUT,
        ...opts.scriptEnv,
        ...opts.stubEnv,
      },
    },
  )
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' }
}

const calls = (): Call[] => {
  if (!fs.existsSync(logFile)) return []
  const out: Call[] = []
  let cur: Call | null = null
  for (const line of fs.readFileSync(logFile, 'utf8').split('\n')) {
    if (line.startsWith('CALL ')) cur = { name: line.slice(5), args: [], env: {} }
    else if (line.startsWith('ARG ') && cur) cur.args.push(line.slice(4))
    else if (line.startsWith('ENV ') && cur) {
      const kv = line.slice(4)
      const i = kv.indexOf('=')
      cur.env[kv.slice(0, i)] = kv.slice(i + 1)
    } else if (line === 'END' && cur) {
      out.push(cur)
      cur = null
    }
  }
  return out
}
const callsOf = (name: string) => calls().filter((c) => c.name === name)

const listBackupDir = () => fs.readdirSync(backupDir)
const dumps = () => listBackupDir().filter((f) => /^prod-.*\.sql\.gz\.age$/.test(f))
const partials = () => listBackupDir().filter((f) => f.endsWith('.partial'))
const markerPath = () => path.join(backupDir, '.yandex-last-month')
const setMarker = (v: string) => fs.writeFileSync(markerPath(), v + '\n')
const readMarker = () => (fs.existsSync(markerPath()) ? fs.readFileSync(markerPath(), 'utf8').trim() : null)

const ageFile = (name: string, hoursOld: number) => {
  const p = path.join(backupDir, name)
  fs.writeFileSync(p, 'old')
  const t = new Date(Date.now() - hoursOld * HOUR_MS)
  fs.utimesSync(p, t, t)
  return name
}

const UPLOAD_FLAGS = ['--s3-no-check-bucket', '--s3-no-head', '--no-check-dest']

describe.skipIf(!SHELL)('backup-prod-db.sh', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-backup-'))
    binDir = path.join(tmp, 'bin')
    backupDir = path.join(tmp, 'backups')
    envFile = path.join(tmp, '.env.production')
    logFile = path.join(tmp, 'calls.log')
    fs.mkdirSync(binDir)
    fs.mkdirSync(backupDir)
    for (const [name, body] of Object.entries(STUBS)) {
      fs.writeFileSync(path.join(binDir, name), body, { mode: 0o755 })
    }
    writeEnvFile(BASE_ENV)
    setMarker('2026-12')
  })

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('SC1: usage error without heartbeat url', () => {
    const r = run({ args: [] })
    expect(r.status).toBe(2)
    expect(r.stderr.toLowerCase()).toContain('usage')
    expect(calls()).toEqual([])
  })

  describe('SC2: fails and names the variable when it is missing or empty', () => {
    it.each(REQUIRED_VARS)('%s missing', (name) => {
      const vars = { ...BASE_ENV }
      delete vars[name]
      writeEnvFile(vars)
      const r = run()
      expect(r.status).not.toBe(0)
      expect(r.stderr).toContain(name)
      expect(calls()).toEqual([])
      expect(dumps()).toEqual([])
    })

    it('empty value counts as missing', () => {
      writeEnvFile({ ...BASE_ENV, YANDEX_BACKUP_BUCKET: '' })
      const r = run()
      expect(r.status).not.toBe(0)
      expect(r.stderr).toContain('YANDEX_BACKUP_BUCKET')
      expect(calls()).toEqual([])
    })
  })

  it('SC3: parses env file by grep — quotes, CRLF, = in value, query params; never evaluates it', () => {
    const marker = path.join(tmp, 'evaluated')
    writeEnvFile(BASE_ENV, { crlf: true, extra: ['# comment', `FOO=$(touch ${toSh(marker)})`] })
    const r = run()
    expect(r.status).toBe(0)
    expect(fs.existsSync(marker)).toBe(false)
    const pg = callsOf('pg_dump')[0]
    expect(pg.args).toContain(`postgresql://bm:${SECRETS.dbPassword}@localhost:5432/bm_prod`)
    const env = callsOf('rclone')[0].env
    expect(env.RCLONE_CONFIG_SELECTEL_SECRET_ACCESS_KEY).toBe(SECRETS.selectelSecret)
    expect(env.RCLONE_CONFIG_SELECTEL_REGION).toBe('ru-3')
  })

  describe('SC4: rejects a bad recipient or missing tools before dumping', () => {
    it('recipient not starting with age1', () => {
      writeEnvFile({ ...BASE_ENV, BACKUP_AGE_RECIPIENT: 'ssh-ed25519 AAAA' })
      const r = run()
      expect(r.status).not.toBe(0)
      expect(r.stderr).toContain('BACKUP_AGE_RECIPIENT')
      expect(callsOf('pg_dump')).toEqual([])
    })

    it.each([
      ['AGE_BIN', 'age'],
      ['RCLONE_BIN', 'rclone'],
    ])('%s does not exist', (varName, tool) => {
      const r = run({ scriptEnv: { [varName]: toSh(path.join(tmp, 'nope', tool)) } })
      expect(r.status).not.toBe(0)
      expect(r.stderr).toContain(tool)
      expect(callsOf('pg_dump')).toEqual([])
    })

    it('AGE_BIN is not executable', () => {
      const p = path.join(tmp, 'age-not-exec')
      fs.writeFileSync(p, 'not a program', { mode: 0o644 })
      const r = run({ scriptEnv: { AGE_BIN: toSh(p) } })
      expect(r.status).not.toBe(0)
      expect(r.stderr).toContain('age')
      expect(callsOf('pg_dump')).toEqual([])
    })
  })

  it('SC5, SC7: happy path creates one timestamped file and prints one ok line; names are unique', () => {
    const r = run()
    expect(r.status).toBe(0)
    expect(dumps()).toHaveLength(1)
    expect(dumps()[0]).toMatch(/^prod-2026-12-14T03-30-[a-z0-9]{12}\.sql\.gz\.age$/)
    expect(partials()).toEqual([])
    const lines = r.stdout.trim().split('\n')
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatch(/^\S+ backup ok: \S+ \(\S+\) uploaded: selectel$/)

    expect(run().status).toBe(0)
    const names = dumps()
    expect(names).toHaveLength(2)
    expect(new Set(names).size).toBe(2)
  })

  it('SC6: the file is the output of pg_dump → gzip → age -r recipient', () => {
    expect(run().status).toBe(0)
    const ageCall = callsOf('age')[0]
    const i = ageCall.args.indexOf('-r')
    expect(i).toBeGreaterThanOrEqual(0)
    expect(ageCall.args[i + 1]).toBe(RECIPIENT)
    const bytes = fs.readFileSync(path.join(backupDir, dumps()[0]))
    expect(bytes.subarray(0, AGE_STUB_HEADER.length).toString()).toBe(AGE_STUB_HEADER)
    expect(gunzipSync(bytes.subarray(AGE_STUB_HEADER.length)).toString()).toBe(PG_STUB_OUTPUT)
    expect(bytes.toString('latin1')).not.toContain('plain-sql-marker')
  })

  describe('SC8, SC9, SC21: a failure in any pipe stage leaves no file and uploads nothing', () => {
    it.each([
      ['pg_dump fails mid-stream', { STUB_PG_FAIL: '1' }, 'dump'],
      ['age fails', { STUB_AGE_FAIL: '1' }, ''],
      ['age writes nothing', { STUB_AGE_EMPTY: '1' }, ''],
      ['disk full: age writes part then fails', { STUB_AGE_PARTIAL: '1' }, ''],
    ])('%s', (_label, stubEnv, mention) => {
      const r = run({ stubEnv })
      expect(r.status).not.toBe(0)
      expect(r.stderr).toMatch(/^backup failed:/m)
      if (mention) expect(r.stderr.toLowerCase()).toContain(mention)
      expect(dumps()).toEqual([])
      expect(partials()).toEqual([])
      expect(callsOf('rclone')).toEqual([])
      expect(callsOf('curl')).toEqual([])
    })
  })

  it('SC10, SC11, SC20: uploads with an env-defined remote and the upload-only flags; no secrets in argv or output', () => {
    const r = run()
    expect(r.status).toBe(0)
    const rc = callsOf('rclone')
    expect(rc).toHaveLength(1)
    const file = dumps()[0]
    expect(rc[0].args).toEqual(['copyto', `${toSh(backupDir)}/${file}`, `SELECTEL:bm-db-backups-spb/${file}`, ...UPLOAD_FLAGS])
    expect(rc[0].env).toMatchObject({
      RCLONE_CONFIG_SELECTEL_TYPE: 's3',
      RCLONE_CONFIG_SELECTEL_PROVIDER: 'Selectel',
      RCLONE_CONFIG_SELECTEL_ENDPOINT: 'https://s3.ru-3.storage.selcloud.ru',
      RCLONE_CONFIG_SELECTEL_REGION: 'ru-3',
      RCLONE_CONFIG_SELECTEL_ACCESS_KEY_ID: SECRETS.selectelKeyId,
      RCLONE_CONFIG_SELECTEL_SECRET_ACCESS_KEY: SECRETS.selectelSecret,
    })

    const keys = [SECRETS.selectelKeyId, SECRETS.selectelSecret, SECRETS.yandexKeyId, SECRETS.yandexSecret]
    for (const c of calls()) {
      for (const a of c.args) for (const k of keys) expect(a).not.toContain(k)
      if (c.name === 'rclone') expect(c.args[0]).toBe('copyto')
    }
    for (const s of [...keys, SECRETS.dbPassword]) {
      expect(r.stdout).not.toContain(s)
      expect(r.stderr).not.toContain(s)
    }
    const source = fs.readFileSync(SCRIPT, 'utf8')
    expect(source).not.toMatch(/\benv\s+[^\n]*RCLONE_CONFIG/)
    expect(source).not.toMatch(/--s3-(access-key-id|secret-access-key)/)
    expect(source).not.toMatch(/^\s*set\s+-[a-z]*x/m)
  })

  it('SC11: secrets stay out of the output when steps fail', () => {
    const failures: Record<string, string>[] = [{ STUB_PG_FAIL: '1' }, { STUB_RCLONE_FAIL: 'SELECTEL' }, { STUB_CURL_FAIL: '1' }]
    for (const stubEnv of failures) {
      const r = run({ stubEnv })
      for (const s of Object.values(SECRETS)) {
        expect(r.stdout).not.toContain(s)
        expect(r.stderr).not.toContain(s)
      }
    }
  })

  it('SC12: Selectel failure keeps the local file and sends no ping', () => {
    const r = run({ stubEnv: { STUB_RCLONE_FAIL: 'SELECTEL' } })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/^backup failed:.*selectel/im)
    expect(dumps()).toHaveLength(1)
    expect(callsOf('curl')).toEqual([])
  })

  describe('SC13–SC16: monthly Yandex copy', () => {
    it.each([
      ['marker is last month', '2026-11'],
      ['marker missing', null],
      ['marker garbage', 'not-a-month'],
    ])('SC13: due when %s', (_label, marker) => {
      if (marker === null) fs.rmSync(markerPath())
      else setMarker(marker)
      const r = run()
      expect(r.status).toBe(0)
      const rc = callsOf('rclone')
      expect(rc).toHaveLength(2)
      const file = dumps()[0]
      expect(rc[1].args).toEqual(['copyto', `${toSh(backupDir)}/${file}`, `YANDEX:bm-db-backups-monthly/${file}`, ...UPLOAD_FLAGS])
      expect(rc[1].env).toMatchObject({
        RCLONE_CONFIG_YANDEX_TYPE: 's3',
        RCLONE_CONFIG_YANDEX_PROVIDER: 'Other',
        RCLONE_CONFIG_YANDEX_ENDPOINT: 'https://storage.yandexcloud.net',
        RCLONE_CONFIG_YANDEX_REGION: 'ru-central1',
        RCLONE_CONFIG_YANDEX_ACCESS_KEY_ID: SECRETS.yandexKeyId,
        RCLONE_CONFIG_YANDEX_SECRET_ACCESS_KEY: SECRETS.yandexSecret,
      })
      expect(readMarker()).toBe('2026-12')
      expect(r.stdout.trim()).toMatch(/uploaded: selectel, yandex$/)
      const curl = callsOf('curl')
      expect(curl).toHaveLength(1)
      expect(curl[0].args).toContain(HEARTBEAT)
    })

    it('SC14: not due when the marker is the current month', () => {
      setMarker('2026-12')
      expect(run().status).toBe(0)
      expect(callsOf('rclone')).toHaveLength(1)
      expect(callsOf('rclone')[0].args[2]).toMatch(/^SELECTEL:/)
      expect(readMarker()).toBe('2026-12')
    })

    it.each([
      ['last run of November (UTC)', '2026-11-30T23:30:00Z', 1],
      ['first run of December (UTC)', '2026-12-01T00:30:00Z', 2],
      ['00:30 run missed, next run of December', '2026-12-01T03:30:00Z', 2],
    ])('SC15: month boundary — %s', (_label, date, expectedUploads) => {
      setMarker('2026-11')
      expect(run({ date }).status).toBe(0)
      expect(callsOf('rclone')).toHaveLength(expectedUploads)
    })

    it('SC16: a failed Yandex upload keeps the file, leaves the marker and is retried next run', () => {
      setMarker('2026-11')
      const r = run({ stubEnv: { STUB_RCLONE_FAIL: 'YANDEX' } })
      expect(r.status).not.toBe(0)
      expect(r.stderr.toLowerCase()).toContain('yandex')
      expect(dumps()).toHaveLength(1)
      expect(readMarker()).toBe('2026-11')
      expect(callsOf('curl')).toEqual([])

      fs.rmSync(logFile)
      expect(run().status).toBe(0)
      expect(callsOf('rclone').some((c) => c.args[2]?.startsWith('YANDEX:'))).toBe(true)
      expect(readMarker()).toBe('2026-12')
    })
  })

  it('SC17: Selectel fails but Yandex is still attempted on a due run; marker updated, no ping', () => {
    setMarker('2026-11')
    const r = run({ stubEnv: { STUB_RCLONE_FAIL: 'SELECTEL' } })
    expect(r.status).not.toBe(0)
    expect(callsOf('rclone').map((c) => c.args[2]?.split(':')[0])).toEqual(['SELECTEL', 'YANDEX'])
    expect(readMarker()).toBe('2026-12')
    expect(callsOf('curl')).toEqual([])
  })

  describe('SC18: heartbeat', () => {
    it('pings once, after the uploads, with -fsS -m 10 <url>', () => {
      setMarker('2026-11')
      expect(run().status).toBe(0)
      const names = calls().map((c) => c.name)
      expect(names.filter((n) => n === 'curl')).toHaveLength(1)
      expect(names.lastIndexOf('rclone')).toBeLessThan(names.indexOf('curl'))
      expect(callsOf('curl')[0].args).toEqual(['-fsS', '-m', '10', HEARTBEAT])
    })

    it('a failed ping fails the run', () => {
      const r = run({ stubEnv: { STUB_CURL_FAIL: '1' } })
      expect(r.status).not.toBe(0)
      expect(r.stderr).toMatch(/^backup failed:.*heartbeat/im)
    })
  })

  describe('SC19: local retention', () => {
    const seed = () => ({
      oldAge: ageFile('prod-2026-12-12T00-30-aaaaaaaaaaaa.sql.gz.age', 49),
      freshAge: ageFile('prod-2026-12-12T03-30-bbbbbbbbbbbb.sql.gz.age', 47),
      oldPartial: ageFile('prod-2026-12-13T00-30-cccccccccccc.sql.gz.age.partial', 25),
      legacyKept: ageFile('prod-2026-12-01.sql.gz', 13 * 24),
      legacyGone: ageFile('prod-2026-11-29.sql.gz', 15 * 24),
      notes: ageFile('notes.txt', 30 * 24),
      marker: '.yandex-last-month',
    })

    it('deletes old dumps and partials, keeps fresh ones and unrelated files', () => {
      const f = seed()
      fs.utimesSync(markerPath(), new Date(Date.now() - 40 * 24 * HOUR_MS), new Date(Date.now() - 40 * 24 * HOUR_MS))
      expect(run().status).toBe(0)
      const left = listBackupDir()
      expect(left).not.toContain(f.oldAge)
      expect(left).not.toContain(f.oldPartial)
      expect(left).not.toContain(f.legacyGone)
      expect(left).toContain(f.freshAge)
      expect(left).toContain(f.legacyKept)
      expect(left).toContain(f.notes)
      expect(left).toContain(f.marker)
    })

    it('still runs when the dump then fails', () => {
      const f = seed()
      expect(run({ stubEnv: { STUB_PG_FAIL: '1' } }).status).not.toBe(0)
      expect(listBackupDir()).not.toContain(f.oldAge)
    })
  })

  const hasDash = spawnSync(SHELL ?? 'sh', ['-c', 'command -v dash']).status === 0
  it.skipIf(!hasDash)('SC22: valid dash syntax and runs under dash', () => {
    const syntax = spawnSync(SHELL as string, ['-c', 'exec dash -n "$1"', 'harness', toSh(SCRIPT)], { encoding: 'utf8' })
    expect(syntax.status).toBe(0)
    const r = run({ shellName: 'dash' })
    expect(r.status).toBe(0)
    expect(dumps()).toHaveLength(1)
  })
})
