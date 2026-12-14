# Spec: prod-db-backups

**Goal:** Back up the production database every 3 hours, encrypted, to Selectel S3 in St Petersburg, and once a month also to Yandex Object Storage, with a heartbeat that fires only when every required step succeeded.

**Story:** As the team running birdwatching.moscow, I want the production database backed up every 3 hours to storage in another city and, monthly, to a second provider, encrypted, so that losing the Moscow data centre or the whole Selectel account does not lose orders and tickets.

## Context
- Today `scripts/ops/backup-prod-db.sh` runs daily (`30 3 * * *`), writes `~/backups/prod-YYYY-MM-DD.sql.gz` (unencrypted, 14 days), and detects a failed `pg_dump` only by checking that the gzip is non-empty. Nothing leaves the VPS (Selectel Moscow ru-7a).
- Buckets, upload-only keys, the age key pair, server env vars and the tools `/home/deploy/bin/age` (v1.4.0, post-quantum `age1pq1…` recipient) and `/home/deploy/bin/rclone` are already set up (`dev/infrastructure.md`, "Off-site backup setup").
- Cron runs the script from the staging checkout as `deploy`, no sudo. `/bin/sh` on Ubuntu 26.04 is dash, which supports `set -o pipefail`.

## What to build
1. Rewrite `scripts/ops/backup-prod-db.sh` (POSIX sh, shebang `#!/bin/sh`, `set -eu`). Implementation note: the dash in Git Bash rejects `set -o pipefail` and the server's dash version is unverified, so each pipe stage records its own failure in a status file instead — same observable behaviour (SC8, SC9, SC21).
2. `dev/runbooks/restore-db.md`: restore runbook (see Docs).
3. Update `dev/infrastructure.md` (see Docs).
4. New tests (see Test plan). No application code changes.

## Behaviour

**Invocation:** `backup-prod-db.sh <heartbeat-url>`. Missing `$1` → usage message on stderr, exit 2, before anything else.

**Time:** everything uses **UTC** (`date -u`): file names, month marker, log line. Cron may use the server's local time; the script does not depend on it. UTC has no DST, so there is no repeated or skipped hour.

**Env contract.** Read from `$ENV_FILE` (default `/home/deploy/prod/birdwatching_moscow/.env.production`) by `grep '^NAME='`, never `source`d. Value = text after the first `=`, with `"` and trailing `\r` removed. `DATABASE_URL` additionally has `?…` removed (as now). Required, non-empty: `DATABASE_URL`, `BACKUP_AGE_RECIPIENT`, and `{SELECTEL,YANDEX}_BACKUP_{ENDPOINT,REGION,BUCKET,ACCESS_KEY_ID,SECRET_ACCESS_KEY}`. All are validated **before** any dump starts (Yandex ones too, even on non-monthly runs, so a typo is found within 3 h, not on the 1st). Error message names the variable, never a value. `BACKUP_AGE_RECIPIENT` must start with `age1`.

**Overridable for tests** (env, with production defaults): `ENV_FILE`, `BACKUP_DIR` (`/home/deploy/backups`), `AGE_BIN` (`/home/deploy/bin/age`), `RCLONE_BIN` (`/home/deploy/bin/rclone`). `pg_dump`, `gzip`, `curl`, `date` resolved via `PATH`.

**Steps, in order:**
1. Validate arg, env file, env vars, that `AGE_BIN` and `RCLONE_BIN` are executable. Any failure → stderr, exit 1, nothing else runs.
2. Local cleanup (runs first so a full disk can recover): delete `$BACKUP_DIR/prod-*.sql.gz.age` older than 2 days (`-mmin +2880`), `*.partial` older than 1 day, and legacy unencrypted `prod-*.sql.gz` (matching the old name pattern only, not `.age`) older than 14 days (`-mmin +20160`). The legacy files are plaintext personal data; they age out on their old schedule.
3. Dump: `pg_dump "$URL" | gzip | "$AGE_BIN" -r "$BACKUP_AGE_RECIPIENT" > "$FILE.partial"`. With `pipefail`, a non-zero exit of any stage fails the run → remove `.partial`, stderr message, exit 1. Then reject a zero-byte `.partial`. Then `mv` to final name.
4. Upload to Selectel (every run), then Yandex if due (monthly rule). Both are attempted even if the first fails, so one outage does not mask the other; all failures are reported; the run fails if any failed.
5. If all required steps succeeded: print the ok line, then `curl -fsS -m 10 "$HEARTBEAT_URL"`. Ping failure → stderr message, exit 1.

**File name:** `$BACKUP_DIR/prod-YYYY-MM-DDTHH-MM-<rand>.sql.gz.age`, UTC, `<rand>` = 12 chars `[a-z0-9]` from `/dev/urandom` (`LC_ALL=C tr -dc 'a-z0-9' </dev/urandom | head -c 12`, taken outside the `pipefail` scope or with `|| true`, because `tr` gets SIGPIPE). The remote object key is the same basename (no prefix). The upload-only keys cannot list the bucket, so the random part is what protects existing objects from being guessed and overwritten.

**Upload (rclone).** `"$RCLONE_BIN" copyto "$FILE" "<REMOTE>:<bucket>/<basename>" --s3-no-check-bucket --s3-no-head --no-check-dest`. Remote is defined only by environment variables `RCLONE_CONFIG_<REMOTE>_TYPE=s3`, `_PROVIDER` (`Selectel` / `Other`), `_ENDPOINT`, `_REGION`, `_ACCESS_KEY_ID`, `_SECRET_ACCESS_KEY` (`REMOTE` = `SELECTEL` / `YANDEX`), set via shell assignment prefix or `export` inside a subshell around the call. **Not** via `env VAR=…` (puts secrets into the `env` process's argv) and never as command-line flags. The script never lists, reads or deletes remotely.

**Monthly rule (recommended: marker file, not clock slot).** Upload to Yandex when `$BACKUP_DIR/.yandex-last-month` does not contain the current UTC `YYYY-MM`. After a **successful** Yandex upload, write the current `YYYY-MM` to that file (write temp + `mv`). Why not "day 01, 00:30": if that single run fails or the server is down, the month would have no Yandex copy at all, and a hand-run on the 2nd would not qualify. With the marker, a failed or missed run is retried by the next run (3 h later) until it succeeds; the heartbeat stays silent meanwhile, which is the right alarm.
- Month boundary: first run at or after 00:00 UTC on the 1st sees the old month in the marker → uploads. A run at 23:30 UTC on the last day still counts for the old month.
- Marker missing (first deployment, or `~/backups` wiped): uploads on that run, even mid-month. Accepted: one extra monthly-class object (kept 12 months, versioned) is harmless and doubles as the first off-provider check.
- Marker corrupt/unparseable: treated as missing.
- Yandex fails: marker not written, local file kept, no ping, next run retries.
- Selectel fails but Yandex succeeds: marker is written (the monthly copy exists); run still fails, no ping.

**Output.** Success, one line on stdout: `<date -u -Is> backup ok: <file> (<du -h size>) uploaded: selectel` or `uploaded: selectel, yandex`. Errors: one or more lines on stderr starting with `backup failed:`. Secrets (DB URL with password, access keys, secret keys) never appear on stdout/stderr, including in error messages (do not echo `$URL`, do not use `set -x`).

**Failure state:** on any failure after step 3, the final local file is **kept** (for a manual upload; the next run's cleanup removes it after 2 days). No heartbeat ping.

## Success criteria
Each is a mechanical check (test harness in Test plan).
- [ ] **SC1** No `$1` → exit 2, stderr contains `usage`, no stub (pg_dump, age, rclone, curl) was called.
- [ ] **SC2** For each of the 12 required vars (DATABASE_URL, BACKUP_AGE_RECIPIENT, 5 SELECTEL_*, 5 YANDEX_*) removed or empty in the env file: exit non-zero, stderr names that var, pg_dump/rclone/curl not called, no `prod-*` file created.
- [ ] **SC3** Env parsing: quoted values lose the quotes, CRLF lines work, a value containing `=` is kept whole, `DATABASE_URL=".../db?schema=public"` reaches `pg_dump` as `.../db` (argv recorded by the stub). A line `export`-less `FOO=$(touch x)` in the env file is not executed (file `x` absent).
- [ ] **SC4** `BACKUP_AGE_RECIPIENT` not starting with `age1` → exit non-zero, pg_dump not called. `AGE_BIN` or `RCLONE_BIN` missing/not executable → exit non-zero, pg_dump not called, stderr names which tool.
- [ ] **SC5** Happy path (stub date = 2026-12-14 03:30:07 UTC, marker = `2026-12`): exit 0; exactly one file in `BACKUP_DIR` matching `^prod-2026-12-14T03-30-[a-z0-9]{12}\.sql\.gz\.age$`; no `.partial` left; stdout is exactly one line matching `^\S+ backup ok: \S+ \(\S+\) uploaded: selectel$`.
- [ ] **SC6** The `age` stub is called with `-r <recipient>`; the local file content equals what the age stub emitted for the gzip of the pg_dump stub's output (stub age = prefix marker + stdin), i.e. the file is the output of the full pipe pg_dump → gzip → age, and plain SQL text is not present in it.
- [ ] **SC7** Two runs in the same minute produce two different file names.
- [ ] **SC8** pg_dump stub emits some bytes then exits 1: exit non-zero, stderr starts `backup failed:` and mentions the dump, no final file and no `.partial` in `BACKUP_DIR`, rclone and curl not called.
- [ ] **SC9** age stub exits 1 (and a variant: writes nothing, exits 0 → zero-byte file): exit non-zero, no final file, no `.partial`, rclone and curl not called.
- [ ] **SC10** Selectel upload: rclone stub is called once with args `copyto <BACKUP_DIR>/<file> SELECTEL:<bucket>/<basename> --s3-no-check-bucket --s3-no-head --no-check-dest`, and its environment contains `RCLONE_CONFIG_SELECTEL_TYPE=s3`, `_PROVIDER=Selectel`, `_ENDPOINT`, `_REGION`, `_ACCESS_KEY_ID`, `_SECRET_ACCESS_KEY` with the env-file values.
- [ ] **SC11** No secret on any command line: for every stub call (pg_dump excepted for the DB URL, which pg_dump needs) argv contains neither access key IDs nor secret keys; the ps-visible argv of `env`/`sh` helpers is not used for them (stub `env` is not on the path; grep of the script source finds no `env ` + `ACCESS_KEY` pattern). Stdout and stderr of every scenario contain none of: DB password, any access key ID, any secret key.
- [ ] **SC12** Selectel upload fails (rclone stub exits 1 for SELECTEL): exit non-zero, stderr `backup failed:` + `selectel`, local final file kept, curl not called.
- [ ] **SC13** Monthly due (marker `2026-11` or missing or garbage, date 2026-12-14): rclone is called twice, second time with remote `YANDEX`, `_PROVIDER=Other`, Yandex bucket/endpoint/keys and the same three flags and the same basename; marker file now contains `2026-12`; stdout ends `uploaded: selectel, yandex`; curl called once with the URL.
- [ ] **SC14** Monthly not due (marker `2026-12`): rclone called exactly once (SELECTEL); marker unchanged.
- [ ] **SC15** Month boundary: with marker `2026-11`, date 2026-11-30 23:30 UTC → no Yandex call; date 2026-12-01 00:30 UTC → Yandex call. Missed run: marker `2026-11`, date 2026-12-01 03:30 (00:30 run did not happen) → Yandex call.
- [ ] **SC16** Yandex fails on a due run (rclone stub exits 1 for YANDEX only): exit non-zero, stderr mentions `yandex`, local file kept, marker **not** updated, curl not called. A following run (stub fixed) uploads to Yandex and updates the marker.
- [ ] **SC17** Selectel fails but Yandex succeeds on a due run: Yandex still attempted, marker updated, exit non-zero, no ping.
- [ ] **SC18** Heartbeat: curl is called only after both stubs' rclone calls returned success, once, with args `-fsS -m 10 <url>`. If curl stub exits 22 → script exits non-zero with `backup failed:` + `heartbeat`.
- [ ] **SC19** Local retention (files with `touch -d`): a 49 h old `prod-*.sql.gz.age` and a 25 h old `.partial` are deleted; a 47 h old `.age` is kept; legacy `prod-*.sql.gz` is kept at 13 days and deleted at 15 days; unrelated files (`.yandex-last-month`, `notes.txt`) are never deleted. Retention also runs when the dump later fails (SC8 scenario with an old file present).
- [ ] **SC20** Remote retention: no stub call (rclone, any) uses a subcommand other than `copyto` (no `delete`, `sync`, `purge`, `ls`, `move`).
- [ ] **SC21** Disk full / write error: age stub exits 1 after writing partial output (simulating ENOSPC) → same as SC9; the final name never exists with partial content.
- [ ] **SC22** Under real `dash` (`sh` on CI ubuntu) the script runs without syntax errors: `dash -n scripts/ops/backup-prod-db.sh` exits 0 and the SC5 scenario is run with `sh` = dash, not bash.
- [ ] **SC23** Docs: `dev/runbooks/restore-db.md` exists and contains `age -d -i`, `gunzip`, `psql`, and a row-count verification step; `dev/infrastructure.md` contains the crontab line `30 */3 * * *` for `backup-prod-db.sh`, the `db-backup-prod` row with `3 h / 1 h`, and no longer contains `not yet implemented` or `Still to do in code`.

## Edge cases
- Month boundary, missed/failed 00:30 run, marker missing/corrupt (see Monthly rule).
- Env file with CRLF, quoted values, `=` inside values, duplicate keys (last one wins), comment lines.
- Two overlapping runs (manual + cron): distinct random names; marker write is atomic (`mv`); at worst Yandex gets two objects for the month. No lock file (YAGNI).
- Heartbeat URL contains no secret, but is not echoed in error output beyond what curl prints.
- `BACKUP_DIR` does not exist → `mkdir -p`; fails clearly if not writable.
- Run time of dump > 3 h is not handled (database is small).

## Error cases
Missing env var; missing/non-executable tools; pg_dump fails before or mid-stream; age fails or yields empty file; disk full (`.partial` removed); Selectel upload fails; Yandex upload fails on a due run; ping fails. In all: stderr `backup failed: <reason>` without secrets, non-zero exit, no ping (except the ping failure itself), final local file kept once it exists.

## Docs (in `dev/infrastructure.md` and runbook)
- Crontab line: `30 */3 * * * …/backup-prod-db.sh <url> >> /home/deploy/backup-prod-db.log 2>&1`.
- Heartbeat table `db-backup-prod`: period **3 h / grace 1 h**; the change itself is made by hand in BetterStack.
- Backups bullets: new file name format, encrypted, 2 days local; remove "not yet implemented", "Still to do in code" and the old "14 days kept" line; document the marker file `~/backups/.yandex-last-month` and that a failed run leaves its file for manual upload.
- Launch checklist (section with "Crontab lines for prod" and BetterStack resume): mention the changed schedule/heartbeat and the restore drill.
- `dev/runbooks/restore-db.md`: download the object from Selectel or Yandex with an **admin** key (rclone/aws-cli; the server's upload-only key cannot read), get the age private key from the password manager, `age -d -i key.txt file.sql.gz.age | gunzip > dump.sql`, `createdb` a fresh scratch DB, `psql … < dump.sql`, verify row counts (`Order`, `Ticket`, `User` etc.) against production, drop the scratch DB, delete the plaintext dump and key file. Note that the file name is not listable by the server key (use the admin key to list).

## Test plan
New `__tests__/scripts/backup-prod-db.test.ts` (existing script tests only cover pure `.mjs` functions, so this is a new pattern: spawn the real script). Harness: per test a temp dir with `bin/` of stub executables (`pg_dump`, `age`, `rclone`, `curl`, `date`; each appends its argv and selected env vars to `calls.log`, behaviour switched by env such as `STUB_PG_FAIL`, `STUB_RCLONE_FAIL=SELECTEL|YANDEX`), a fake env file, `BACKUP_DIR` in the temp dir, `AGE_BIN`/`RCLONE_BIN` pointing at stubs, `PATH=<tmp>/bin:/usr/bin:/bin`. `date` stub returns a fixed time per format flag. Run with `execFileSync('sh', [script, url], …)` via `spawnSync`.
- The suite runs wherever an `sh` is found (Linux CI; on the Windows dev machine, Git Bash's `sh.exe`) and is skipped only when there is none, so the RED step can be seen locally. Paths handed to the shell are converted to POSIX form (`C:\x` → `/c/x`).
- Docs checks in `__tests__/scripts/backup-docs.test.ts` (read files, assert strings).

| SC | Test |
|---|---|
| SC1 | backup-prod-db: "usage error without heartbeat url" |
| SC2 | "fails and names the variable when X is missing" (`it.each` over 12 vars) |
| SC3 | "parses env file by grep: quotes, CRLF, = in value, query params; never evaluates it" |
| SC4 | "rejects bad recipient / missing tools" |
| SC5, SC7 | "happy path creates one timestamped file, prints one ok line" |
| SC6 | "file is output of pg_dump → gzip → age -r recipient" |
| SC8, SC9, SC21 | "failure in any pipe stage leaves no file" (`it.each` stage) |
| SC10, SC11, SC20 | "uploads with env remote and flags, no secrets in argv or output, only copyto" |
| SC12, SC17 | "selectel failure keeps file, no ping; yandex still attempted" |
| SC13–SC16 | "monthly rule" cases (`it.each` marker/date table) + "failed yandex retried next run" |
| SC18 | "pings only after uploads; ping failure fails the run" |
| SC19 | "local retention" |
| SC22 | "dash syntax check and run under dash" (skipped if `dash` absent) |
| SC23 | backup-docs.test.ts |

TDD order per CLAUDE.md: commit failing tests first, then rewrite the script.

## Out of scope
WAL archiving / PITR; changing bucket settings, lifecycle or keys; BetterStack API automation (heartbeat edit is manual); restore automation (runbook only); remote deletion or listing; restore drill execution (a launch-checklist item, not a test); alerting on backup size anomalies; lock file against overlapping runs.

## Technical notes
**Files likely affected:** `scripts/ops/backup-prod-db.sh`, `dev/infrastructure.md`, `dev/runbooks/restore-db.md` (new), `__tests__/scripts/backup-prod-db.test.ts` (new), `__tests__/scripts/backup-docs.test.ts` (new).
**Constraints:** POSIX sh + `pipefail` only (no bash arrays, no `[[ ]]`, no `local` beyond what dash supports); no new dependencies; script must stay executable (`git update-index --chmod=+x`); the file is deployed to the server by the staging deploy.
**Dependencies:** `pg_dump`, `gzip`, `/home/deploy/bin/age`, `/home/deploy/bin/rclone`, `curl`, `find`, `du`.

## Decisions (Gate 1, approved 2026-12-14)
1. Legacy plaintext `prod-*.sql.gz` files age out after 14 days (no early delete).
2. The first run after deploy uploads to Yandex mid-month — accepted (it doubles as a live check); no marker seeding.
3. Shell tests run locally via Git Bash `sh` when present, not only on CI.
4. One spec, not split.
