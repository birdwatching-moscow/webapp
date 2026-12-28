# Infrastructure

Services required to run the project, and how they are configured on the server. Credentials (passwords, keys, server IP) are stored outside the repository — in the team password manager.

How the project works: [`docs/developer-guide.en.md`](../docs/developer-guide.en.md). Server setup from scratch and deploys: [`DEPLOY.md`](../DEPLOY.md).

**Contents**
- Services: [Selectel VPS](#selectel-vps) · [PostgreSQL](#postgresql) · [Yandex Cloud Postbox](#yandex-cloud-postbox) · [Robokassa](#robokassa)
- Cron jobs: [Walk reminders](#walk-reminder-cron) (also the cron secret setup for staging and production) · [Payment reconciliation](#payment-reconciliation-cron) · [Open issues digest](#open-issues-digest-cron) · [Expired token cleanup](#expired-token-cleanup-cron)
- [Monitoring and alerts (BetterStack)](#monitoring-and-alerts-betterstack): uptime, SSL, heartbeats, server checks, DB backups, log alerts, email deliverability
- [Production environment](#production-environment-envproduction) · [Production launch checklist](#production-launch-checklist)

---

## Selectel VPS

**Role:** the server that runs the application.

The project is deployed on a VPS, not a serverless platform. This means:
- no function execution time limits
- long-running background tasks are fine (the app runs as a normal Node.js process under pm2)

**Configured outside the repo:** IP address, SSH key, nginx config, systemd unit for the app process.

### Server

| | |
|---|---|
| RAM | 3.8 GiB |
| Swap | 2 GiB file `/swapfile` (in `/etc/fstab`, survives reboots), `vm.swappiness=10` (`/etc/sysctl.d/99-swappiness.conf`) — used only when RAM is nearly full |
| Disk | 20 GB, one filesystem `/` (57 % used in Dec 2026; `server-disk` alerts at 80 %) |
| Users | `deploy` — runs both pm2 apps, owns the crontab and the checkouts in `~/staging` and `~/prod`; has `sudo`. `root` — only for system changes |

**Memory budget:** both apps are capped at 600M each (`ecosystem.config.cjs`), plus PostgreSQL, plus a deploy build (`next build`, ~1–1.5 GB while it runs). That fits in 3.8 GiB; swap is the safety margin. If you add another service or raise the cap, check `free -h` first.

**Getting root / the `deploy` sudo password.** Both passwords are in the team password manager. Root cannot log in over SSH with a key. If a password is lost:
1. Selectel control panel → the server → **Консоль** tab. The root password is shown at the top of that page (**Логин: root, Пароль**, with a copy button).
2. In the console, log in as `root` with that password (if it shows an old `deploy` session, run `su -` and enter the root password).
3. `passwd deploy` sets a new `deploy` password without the old one. Save it in the password manager.
4. Type `exit` and do the rest from a normal SSH session as `deploy` with `sudo` — copy-paste is awkward in the web console.

---

## PostgreSQL

**Role:** primary database. Schema managed by Prisma.

| Environment | Where it runs |
|---|---|
| Local | Docker (`docker compose up -d`) |
| Production | Same VPS (Selectel) |

**Env variable:**
```
DATABASE_URL=postgresql://user:password@host:5432/birdwatching_moscow
```

---

## Yandex Cloud Postbox

**Role:** transactional email — welcome, password reset, login code, payment confirmation.

Sent through the Postbox **SES-compatible API** (`@aws-sdk/client-sesv2`, endpoint `https://postbox.cloud.yandex.net`, region `ru-central1`), configured in `lib/mail.ts`. No SMTP.

A verified sender domain is required — add DKIM and SPF DNS records via the Yandex Cloud console.

**Getting credentials:**
```bash
yc iam api-key create --scope yc.postbox.send
# id     → POSTBOX_KEY_ID
# secret → POSTBOX_KEY_SECRET
```

**Env variables** (`.env.production` on the server):
```
POSTBOX_KEY_ID=           # id from api-key create
POSTBOX_KEY_SECRET=       # secret from api-key create
POSTBOX_FROM_ADDRESS=     # verified sender address, e.g. no-reply@birdwatching.moscow
POSTBOX_FROM_NAME='Birdwatching Moscow'
```

⚠️ Older versions of this doc named them `POSTBOX_SMTP_USER` / `POSTBOX_SMTP_PASSWORD` — the code never read those. If a server has only the old names, **no email is sent at all** (login codes, tickets, alerts). Check names (not values) with `grep -o '^POSTBOX_[A-Z_]*' .env.production`, then confirm with «Отправить тестовое письмо» on `/admin/alerts`.

**When `POSTBOX_KEY_ID` is unset** (local development, or a misconfigured server): every send is skipped and returns false; the mail logger writes `mail not configured` at warn once per process, and «Отправить тестовое письмо» shows «Почта не настроена на этом сервере».

---

## Robokassa

**Role:** payment processing. The payment form opens in Robokassa's iframe over our checkout modal (`Robokassa.StartPayment`, script `https://auth.robokassa.ru/Merchant/bundle/robokassa_iframe.js`), not a redirect. No SDK: signatures are made with `node:crypto` (`lib/payments/robokassa/`). Spec: `dev/specs/robokassa-payment/spec.md`.

The app runs in one of three modes, switched via env:

| Mode | Behaviour |
|---|---|
| `stub` (default) | No requests to Robokassa; fixed stub passwords in code. The checkout modal shows `/dev/robokassa/<invId>` in its iframe, with «Оплатить» / «Отменить». Refused at startup when `APP_ENV=production` (anyone could mark orders paid) |
| `test` | Real Robokassa form with `IsTest=1`, the cabinet's **test** passwords; no money moves. Reconciliation is off (OpStateExt does not report test payments) |
| `live` | Real payments, the cabinet's real passwords |

**Env variables:**
```
ROBOKASSA_MODE=stub              # stub | test | live
ROBOKASSA_MERCHANT_LOGIN=        # required in test/live (shop identifier)
ROBOKASSA_PASSWORD1=             # required in test/live: signs the payment form
ROBOKASSA_PASSWORD2=             # required in test/live: verifies ResultURL, signs OpStateExt
ROBOKASSA_HASH_ALGORITHM=md5     # md5 | sha1 | sha256 | sha384 | sha512 — must equal the cabinet setting (sha256 for prod)
ROBOKASSA_VERIFY_IP=true         # false locally and on staging in stub mode
ROBOKASSA_RECEIPT_ENABLED=true
ROBOKASSA_RECEIPT_TAX=none       # none | vat0 | vat10 | vat110 | vat20 | vat120
```
Missing login/passwords in `test`/`live`, or an unknown tax while receipts are enabled, throw at startup and name the variable. Test and live use different password pairs: switching mode means switching passwords too.

**Cabinet settings** (Robokassa cabinet → the shop → technical settings): ResultURL `{APP_URL}/api/payments/robokassa/result`, method POST; SuccessURL and FailURL `{APP_URL}/checkout/return` (GET); hash algorithm = `ROBOKASSA_HASH_ALGORITHM`; Password #3 unused. Checklist: [`DEPLOY.md`](../DEPLOY.md) «Robokassa cabinet».

**How the ResultURL checks a notification** (`app/api/payments/robokassa/result/route.ts`, POST form or GET query, same handling):
1. **Sender IP** must be Robokassa's: `185.59.216.65`, `185.59.217.65` (`lib/payments/robokassa/allowlist.ts`, from docs.robokassa.ru). Else `403` and warn `robokassa result from non-allowlisted IP`. `ROBOKASSA_VERIFY_IP=false` turns the check off.
2. **Parameters** `OutSum`, `InvId`, `SignatureValue` must be present and valid: none at all → `400`, warn only (probes, the post-deploy smoke); malformed → `400` and error `robokassa result failed validation`.
3. **Signature** `hash(OutSum:InvId:Password2[:Shp_* sorted])`, case-insensitive. Mismatch → `400` `bad sign` and error `robokassa result signature mismatch` — a forgery, or the hash algorithm / password #2 differs from the cabinet (then *every* payment fails until fixed).
4. **Order:** the order is found by `paymentInvId = InvId`; `Shp_orderId` must be the same order, else `400` `bad order`. The amount is compared in `applyPaymentResult` (mismatch → flagged for review, answer still `OK`).
5. Answer `OK<InvId>` (text/plain): Robokassa stops retrying. An internal error answers `500` (Robokassa retries) and logs `robokassa result processing failed for invoice <id>`.

There is **no cancel notice**: an invoice the buyer abandoned ends as `FAILED` through the reconciliation cron (live), or `EXPIRED` on read when the hold runs out. `ExpirationDate` (Moscow time, the end of the hold) is sent so Robokassa stops accepting it afterwards.

⚠️ **Receipts are not settled yet.** With receipts on, the form carries a 54-FZ `Receipt` (`payment_method: full_payment`, `payment_object: service`, tax `ROBOKASSA_RECEIPT_TAX`). The merchant currently pays the self-employed tax (НПД): confirm with Robokassa which receipt setup applies before switching to `live`; `ROBOKASSA_RECEIPT_ENABLED` / `ROBOKASSA_RECEIPT_TAX` follow from that decision.

**Not verified yet (no account):** receipt encoding in the signature, test-mode `OutSum` decimals, OpStateExt state codes, `ExpirationDate` time zone, CSP for the iframe script. The list to go through once the account exists: spec «Manual verification».

Docs: https://docs.robokassa.ru/

---

## Walk reminder cron

**Role:** sends the walk reminder email (built from «Информация в билете») to paid orders. Route: `GET|POST /api/cron/walk-reminders`, implemented in `lib/reminders/sendWalkReminders.ts`.

Responses:

| Status | Body | Meaning |
|---|---|---|
| 200 | `{"sent":…,"skipped":…,"failed":0}` | Run OK |
| 500 | `{"sent":…,"skipped":…,"failed":N}` (N > 0) | Some reminders failed to send; they are retried next hour while still in the window |
| 500 | `{"error":"Not configured"}` | `CRON_SECRET` not set in the app env; nothing sent |
| 500 | `{"error":"Internal error"}` | Job crashed (e.g. DB unavailable) |
| 401 | `{"error":"Unauthorized"}` | Wrong or missing `Authorization` header (logged as a warning, without the header value) |

### Monitoring: how you find out a run failed

| Failure | How you learn about it |
|---|---|
| Job crashed, reminder send failed, `CRON_SECRET` missing | Error alert email to the alert recipients (/admin/alerts, fallback `ALERT_EMAIL`; `lib/alertSink.ts`, max one per error per 5 min). Caveat: the alert also goes through Postbox, so a Postbox outage hides it. **Also** caught by the heartbeat. |
| Wrong secret (401) | Warning in the logs (BetterStack if `LOGTAIL_TOKEN` is set) — no email. Caught by the heartbeat. |
| App down / 502 / connection refused, cron not running, server rebooted, crontab line removed | Only the heartbeat — the app is never reached, so it cannot report anything. |

**Heartbeat (dead man's switch).** Each cron line pings a BetterStack heartbeat URL **only if the call returned 2xx** (`--fail-with-body` turns 4xx/5xx into a failure while still writing the response to the log, and `&&` skips the ping). If no ping arrives within period + grace, BetterStack alerts.

1. BetterStack → Uptime → Heartbeats → *Create heartbeat*: period **1 hour**, grace **15 minutes**, choose the alert recipients (email/Telegram). One heartbeat per environment (`walk-reminders-staging`, `walk-reminders-prod`).
2. Copy its URL (`https://incidents.betterstack.com/api/v1/heartbeat/<id>`) into the crontab line — see the crontab steps below. The URL is not secret-critical (it can only report "alive"), but keep it out of the repo anyway.
3. While an environment is intentionally stopped, comment out its crontab line (`#`) and pause its heartbeat in BetterStack, otherwise it alerts every hour.



> These instructions describe the **staging** app. For production see [Production setup](#production-setup) below — it uses its own app folder, port, secret, secret file and log file.

| | Staging |
|---|---|
| Server user | `deploy` |
| Process manager | pm2 (as `deploy`, started by `pm2-deploy.service`), app name `birdwatching` |
| App folder (`exec cwd`) | `/home/deploy/staging/birdwatching_moscow` |
| App port | `127.0.0.1:3000` |
| Secret header file | `/home/deploy/.cron-walk-reminders` (mode `600`) |
| Cron log | `/home/deploy/cron-walk-reminders.log` |

The cron calls the app **directly on `127.0.0.1:3000`, not through nginx**: the staging domain is behind nginx basic auth, which also uses the `Authorization` header, so a request through nginx is rejected by nginx (HTML 401 page) before it reaches the app.

1. **Secret in the app env.** Generate a long random value (`openssl rand -hex 32`) and put it into `/home/deploy/staging/birdwatching_moscow/.env.production` as a single line `CRON_SECRET=<value>` (check there is exactly one: `grep -c "^CRON_SECRET=" .env.production`). Never paste the value into chats or commit it.
2. **Same secret in a private header file** (keeps it out of `crontab -l` and the process list):
   ```bash
   SECRET=$(grep '^CRON_SECRET=' /home/deploy/staging/birdwatching_moscow/.env.production | cut -d= -f2-)
   echo "Authorization: Bearer $SECRET" > /home/deploy/.cron-walk-reminders
   chmod 600 /home/deploy/.cron-walk-reminders
   unset SECRET
   ```
3. **Restart so Next.js re-reads `.env.production`** (it is only read at startup):
   ```bash
   pm2 restart birdwatching --update-env
   ```
4. **Test by hand** — expect `200` with JSON counts:
   ```bash
   curl -sS -w "\n%{http_code}\n" -X POST -H @/home/deploy/.cron-walk-reminders http://127.0.0.1:3000/api/cron/walk-reminders
   ```
   `500 Not configured` → app does not see `CRON_SECRET` (wrong file or not restarted); `401` JSON → header file and `.env.production` values differ; `404` → reminder code not deployed.
5. **Crontab** (`crontab -e` as `deploy`; absolute paths, file must end with a newline):
   ```
   0 * * * * curl -sS --fail-with-body -X POST -w "\n" -H @/home/deploy/.cron-walk-reminders http://127.0.0.1:3000/api/cron/walk-reminders >> /home/deploy/cron-walk-reminders.log 2>&1 && curl -fsS -m 10 https://incidents.betterstack.com/api/v1/heartbeat/<staging-heartbeat-id> > /dev/null
   ```
   Check with `crontab -l` and, after the next full hour, `tail -n 3 /home/deploy/cron-walk-reminders.log` (this server's `tail` needs `-n 3`, not `-3`).

### Production setup

Production runs on the same VPS as a second pm2 app, `birdwatching-prod` (user `deploy`). Do this when the reminder code is deployed to production.

| | Production |
|---|---|
| Process manager | pm2 (as `deploy`), app name `birdwatching-prod` |
| App folder (`exec cwd`) | `/home/deploy/prod/birdwatching_moscow` |
| App port | `127.0.0.1:3001` — nginx `sites-available/birdwatching-prod` proxies `birdwatching.moscow` to `localhost:3001`; staging uses `3000` |
| Secret header file | `/home/deploy/.cron-walk-reminders-prod` (mode `600`) |
| Cron log | `/home/deploy/cron-walk-reminders-prod.log` |

Use a **different secret from staging**, so a leaked staging secret cannot trigger production sends.

0. **Make sure prod listens on 3001.** `next start` defaults to 3000 and `PORT` cannot be set in `.env` (Next.js reads it before loading env files), so it is set in `ecosystem.config.cjs` (see «pm2 apps and memory limit»). One-time setup (the deploy workflow's `pm2 restart birdwatching-prod` keeps it):
   ```bash
   cd /home/deploy/prod/birdwatching_moscow
   pm2 delete birdwatching-prod
   pm2 start ecosystem.config.cjs --only birdwatching-prod
   pm2 save
   ```
   **Check the app is up and on its own port:**
   ```bash
   pm2 list                      # birdwatching-prod: status online, uptime growing, ↺ not increasing
   ss -ltn | grep 3001    # something LISTENs on the prod port
   ```
   If it keeps restarting, see `pm2 logs birdwatching-prod --lines 40 --nostream` first:
   - `CLI.COMMAND_MOVED` / ``migrate deploy` has been replaced`` → `prisma` resolves to the Prisma 8 CLI instead of the project's pinned Prisma 7. Run `pnpm install --frozen-lockfile` in the app folder (dev dependencies included — `prisma` is a devDependency) and check `pnpm exec prisma --version` prints `7.10.1`.
   - `EADDRINUSE` → port clash with staging; give prod its own `PORT`.
1. **Secret in the prod env** — a new value, one line in `/home/deploy/prod/birdwatching_moscow/.env.production`:
   ```bash
   cd /home/deploy/prod/birdwatching_moscow
   grep -c "^CRON_SECRET=" .env.production      # must print 0 before adding, 1 after
   echo "CRON_SECRET=$(openssl rand -hex 32)" >> .env.production
   ```
   Make sure the previous last line ended with a newline (`tail -n 2 .env.production | sed 's/=.*/=…/'` shows `CRON_SECRET=…` on its own line).
2. **Header file from that value:**
   ```bash
   SECRET=$(grep '^CRON_SECRET=' /home/deploy/prod/birdwatching_moscow/.env.production | cut -d= -f2-)
   echo "Authorization: Bearer $SECRET" > /home/deploy/.cron-walk-reminders-prod
   chmod 600 /home/deploy/.cron-walk-reminders-prod
   unset SECRET
   ```
3. **Restart:** `pm2 restart birdwatching-prod --update-env`
4. **Test by hand** — expect `200` with JSON counts:
   ```bash
   curl -sS -w "\n%{http_code}\n" -X POST -H @/home/deploy/.cron-walk-reminders-prod http://127.0.0.1:3001/api/cron/walk-reminders
   ```
5. **Add a second line to the same crontab** (`crontab -e` as `deploy`, keep the staging line):
   ```
   0 * * * * curl -sS --fail-with-body -X POST -w "\n" -H @/home/deploy/.cron-walk-reminders-prod http://127.0.0.1:3001/api/cron/walk-reminders >> /home/deploy/cron-walk-reminders-prod.log 2>&1 && curl -fsS -m 10 https://incidents.betterstack.com/api/v1/heartbeat/<prod-heartbeat-id> > /dev/null
   ```
   `crontab -l` should then show two lines: staging (`:3000`, `.cron-walk-reminders`) and production (`:3001`, `.cron-walk-reminders-prod`).

Calling `127.0.0.1` directly works whether or not nginx protects the production domain, and keeps the request on the server.

The job runs at the top of every hour and relies on that cadence. The server time zone does not matter — all reminder timing is computed in absolute time / Europe/Moscow.

**Timing:** for «за N дней» the reminder goes out in the run one hour before exactly N×24h before the start, and never later than 24h before the start. Orders paid after that moment get no reminder. Each (order, walk) gets at most one reminder (`OrderItem.reminderSentAt`); a failed send is retried by the next hourly run while still inside the window.

**Local development:** with `POSTBOX_KEY_ID` unset, sends count as failed and nothing is marked as sent. Trigger manually with `curl -X POST -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/walk-reminders` (set `CRON_SECRET` in `.env.local` first).

## Payment reconciliation cron

**Role:** catches payments that Robokassa charged but whose ResultURL callback never arrived (buyer charged, no tickets), and fails abandoned invoices (Robokassa sends no cancel notice). Route: `GET|POST /api/cron/reconcile-payments`, implemented in `lib/jobs/reconcilePayments.ts`. Specs: `dev/specs/browser-errors-and-payment-reconciliation/spec.md` (Part B), `dev/specs/robokassa-payment/spec.md`.

- Every **10 minutes** it selects up to 50 `PENDING`/`AWAITING_PAYMENT` orders without a `paymentIssue`, created between 48 h and 20 min ago, and asks Robokassa's OpStateExt (`InvoiceID` = `paymentInvId`, signed with password #2, read-only) for each one, one call every 250 ms.
- Completed (state 100) → `applyPaymentResult` (tickets + «order-paid» email, exactly like the ResultURL; the `OpKey` is saved for future refunds) and an **error** log `payment reconciled after missed webhook: order <id>` → alert email + BetterStack. Canceled (10) or invoice unknown to Robokassa → order `FAILED`, warn log. Initiated / suspended / money received (5, 80, 50) → skipped.
- One failing order doesn't stop the rest; a 429 from Robokassa ends the run early. Any failure → HTTP 500 → no heartbeat ping.
- Same auth as the walk reminders (`Authorization: Bearer $CRON_SECRET`, shared `lib/api/cronAuth.ts`), so the existing header files are reused.
- Runs only in `ROBOKASSA_MODE=live`; in `stub` and `test` it answers `{ skipped: true }` (OpStateExt does not see test payments).

**Staging crontab line** (test once first: `curl -sS -w "\n%{http_code}\n" -X POST -H @/home/deploy/.cron-walk-reminders http://127.0.0.1:3000/api/cron/reconcile-payments` → `200` and counts):

```
*/10 * * * * curl -sS --fail-with-body -X POST -w "\n" -H @/home/deploy/.cron-walk-reminders http://127.0.0.1:3000/api/cron/reconcile-payments >> /home/deploy/cron-reconcile-payments.log 2>&1 && curl -fsS -m 10 https://incidents.betterstack.com/api/v1/heartbeat/<payment-reconcile-staging-id> > /dev/null
```

**Production** (when it launches): same line with port `3001`, `.cron-walk-reminders-prod`, `cron-reconcile-payments-prod.log` and the `payment-reconcile-prod` heartbeat.

The heartbeats are not in `scripts/ops/betterstack-setup.mjs`; create them by hand (see §3 below).

## Open issues digest cron

**Role:** once a day, emails the alert recipients the payment issues («Требуют проверки» on `/admin/orders`) still not marked resolved on orders created at least 24 h ago, so a flagged order is not forgotten (each mismatch/oversell alert is emailed only once). Route: `GET|POST /api/cron/open-issues-digest`, implemented in `lib/jobs/sendOpenIssuesDigest.ts`. Spec: `dev/specs/open-issues-digest/spec.md`.

- Nothing is sent when there is nothing to review (200 `{ open: 0, listed: 0, sent: false }`).
- One email (`open-issues-digest`) to the current alert recipients, straight through Postbox — never `alertSink`. Up to 20 orders, oldest first, then «и ещё N»; BW code, short id, issue text, order creation time (МСК), link to `/admin/orders/<id>`. No buyer data.
- Success: 200 and `info` `open payment issues digest sent` (`open`, `listed`, `orderIds`). Mail not configured or refused: 500 and `warn` `open payment issues digest not sent` — the heartbeat ping is skipped, so the heartbeat alerts.
- Same auth and header file as the other cron routes (`lib/api/cronAuth.ts`). No same-day guard: a manual second call sends a second email.

**Time zone matters here** (unlike the hourly jobs): the line below targets 09:00 Moscow. Moscow is UTC+3 with no DST, so on a server in UTC use `0 6 * * *`; check with `timedatectl` first.

**Staging crontab line** (test once first: `curl -sS -w "\n%{http_code}\n" -X POST -H @/home/deploy/.cron-walk-reminders http://127.0.0.1:3000/api/cron/open-issues-digest` → `200` and counts):

```
0 6 * * * curl -sS --fail-with-body -X POST -w "\n" -H @/home/deploy/.cron-walk-reminders http://127.0.0.1:3000/api/cron/open-issues-digest >> /home/deploy/cron-open-issues-digest.log 2>&1 && curl -fsS -m 10 https://incidents.betterstack.com/api/v1/heartbeat/<open-issues-digest-staging-id> > /dev/null
```

**Production** (when it launches): same line with port `3001`, `.cron-walk-reminders-prod`, `cron-open-issues-digest-prod.log` and the `open-issues-digest-prod` heartbeat. The heartbeats are created by hand (not in `scripts/ops/betterstack-setup.mjs`).

## Expired token cleanup cron

**Role:** once a day, deletes one-time sign-in rows nobody can use any more, so the tables don't grow forever. Route: `GET|POST /api/cron/cleanup-expired-tokens`, implemented in `lib/jobs/cleanupExpiredTokens.ts`.

- Deletes `LoginCode`, `PasswordResetToken` and `AdminLoginChallenge` rows whose `expiresAt` **or** `usedAt` is more than **24 h** ago (`TOKEN_CLEANUP_RETENTION_MS`). The grace period keeps recently expired codes, so the sign-in form still answers «код истёк» rather than «неверный код».
- Success: 200 `{ loginCodes, passwordResetTokens, adminLoginChallenges }` (rows deleted per table) and an `info` log `expired tokens cleaned up` when anything was deleted. DB failure: 500 and an `error` log `expired token cleanup failed` (alert email + BetterStack); the heartbeat ping is skipped.
- Same auth and header file as the other cron routes (`lib/api/cronAuth.ts`). Safe to call by hand any number of times.
- Time of day doesn't matter; the line below runs at 03:00 Moscow on a UTC server (`0 0 * * *`).

**Heartbeat:** BetterStack → Heartbeats → *Create heartbeat* `token-cleanup-staging`: period **1 day**, grace **1 hour**. Use the ping URL exactly as BetterStack shows it.

**Staging crontab line** (test once first: `curl -sS -w "\n%{http_code}\n" -X POST -H @/home/deploy/.cron-walk-reminders http://127.0.0.1:3000/api/cron/cleanup-expired-tokens` → `200` and counts). Installed on staging since 2026-12-12:

```
# Expired token cleanup: staging (daily 00:00 UTC = 03:00 Moscow)
0 0 * * * curl -sS --fail-with-body -X POST -w "\n" -H @/home/deploy/.cron-walk-reminders http://127.0.0.1:3000/api/cron/cleanup-expired-tokens >> /home/deploy/cron-cleanup-expired-tokens.log 2>&1 && curl -fsS -m 10 https://incidents.betterstack.com/api/v1/heartbeat/<token-cleanup-staging-id> > /dev/null
```

Check a run with `tail -n 3 /home/deploy/cron-cleanup-expired-tokens.log` — one JSON line with the counts per run.

**Production** (when it launches): same line with port `3001`, `.cron-walk-reminders-prod`, `cron-cleanup-expired-tokens-prod.log` and a `token-cleanup-prod` heartbeat. The heartbeats are created by hand (not in `scripts/ops/betterstack-setup.mjs`).

---

## Monitoring and alerts (BetterStack)

All external monitoring runs in BetterStack (the same account that receives app logs via `LOGTAIL_TOKEN`).

**Shipping app logs.** One BetterStack source per environment (`bm-staging`, later `bm-production`). In each app's `.env.production`:
```
LOGTAIL_TOKEN=<source token>
LOGTAIL_INGESTING_HOST=<source ingesting host, e.g. s1234567.us-west-2a.betterstackdata.com>
APP_ENV=staging            # or production — labels every record; without it staging is labelled "production"
```
Both values are on the source's page (Telemetry → Sources → the source). The old shared host `in.logs.betterstack.com` rejects these tokens (401). Restart the app after changing them (`pm2 restart birdwatching`). If shipping fails, the app writes `[logtail] sending logs to … failed: HTTP 401` to the pm2 log (at most once per 5 min). Quick check from the server: `curl -sS -o /dev/null -w "%{http_code}\n" -X POST https://<ingesting-host> -H "Authorization: Bearer <token>" -H "Content-Type: application/json" -d '{"message":"test"}'` → `202`.

**The app's own error emails.** Every **error-level** log is emailed by the app itself (`lib/alertSink.ts`, max one per message per 5 min) to the **alert recipients**. A SUPERADMIN edits the list on **/admin/alerts** («Кому приходят письма об ошибках»; stored in the `AlertRecipient` table; every change is emailed to the old and new recipients). While that list is empty, `ALERT_EMAIL` from `.env.production` is used, then `ADMIN_EMAIL`. The app caches the list in memory and re-reads it every 60 s, so alerts still go out when the DB is down (to the last known list, else `ALERT_EMAIL`). The cache is one per process (`globalThis` — Next bundles server actions and route handlers separately), it is loaded at startup (`instrumentation.ts` → `warmAlertRecipients`), and an error that happens before it has loaded waits up to 3 s for it, so alerts go to the /admin/alerts list also right after a deploy. `ALERT_EMAIL` is only an emergency fallback, used when the app could not read the list since it started (DB unreachable at startup) — the /admin/alerts list stays the one place to manage recipients. **Set `ALERT_EMAIL` to a shared inbox someone reads**, e.g. `ALERT_EMAIL=birdwatching@mail.ru` (staging has it; set the same on production), rather than duplicating the /admin/alerts list. Everything below covers what the app cannot report on its own. Set recipients once in BetterStack (team members / email / Telegram) and use them for every monitor.

Admins see a short, non-technical description of every alert at **/admin/alerts** (`lib/admin/alertsContent.ts`). When an alert is added, renamed or removed in BetterStack, update that file too; `__tests__/admin/alerts-page.test.tsx` lists the expected names.

Priority order: 1 → 2 → 3 before launch; 4 before real orders; 5–6 when convenient.

### 1. Uptime monitors (Uptime → Monitors → Create monitor)

| Monitor | Type | URL | Settings |
|---|---|---|---|
| `prod-site` | Keyword | `https://birdwatching.moscow/` | Keyword: a phrase from the home page **body** (see note); check every 1 min (or plan minimum); confirmation period 2 min; recovery 3 min |
| `prod-walks` | Keyword | `https://birdwatching.moscow/walks` | Keyword: a phrase from the walks page body; every 3 min — catches DB problems (the page reads walks from the DB) |
| `staging-site` | Keyword | staging URL | Same as `prod-site`; **Advanced → HTTP basic auth**: staging nginx user/password (staging is behind basic auth) |

Notes:
- Keyword (not plain status) monitors catch a 200 page that renders an error. Pick the keyword from the page **body**, not the header/footer: `Прогулки` is in the header nav, so it appears on every page, including error pages. Copy a heading or sentence from the live page and update the monitor if that copy changes.
- Pause `prod-*` monitors while production is intentionally stopped (a paused monitor sends no alerts).
- Checks run from BetterStack regions (EU/US/Asia/AU) — if the site is ever geo-restricted, a monitor shows it as down.

### 2. SSL and domain expiry (in the `prod-site` monitor → Advanced settings)

- **SSL certificate expiration: 14 days.** Certificates are renewed automatically on the server; this alert fires only if renewal silently fails. Set it on `staging-site` too — each hostname has its own certificate.
- **Domain expiration: 30 days** for `birdwatching.moscow` (needs a paid BetterStack plan). Without it, put the registrar's renewal date in a shared calendar.

### 3. Heartbeats (Uptime → Heartbeats)

Each heartbeat expects a ping at least once per period; a missing ping = alert. Pings are sent **only after the job succeeded** (`--fail-with-body` / `-f` + `&&`, or the script's own exit code).

| Heartbeat | Period / grace | Pinged by |
|---|---|---|
| `walk-reminders-staging` | 1 h / 15 min | staging crontab line — see «Walk reminder cron» |
| `walk-reminders-prod` | 1 h / 15 min | prod crontab line (pause while prod is stopped) |
| `payment-reconcile-staging` | 10 min / 10 min | staging crontab line — see «Payment reconciliation cron» (create by hand) |
| `payment-reconcile-prod` | 10 min / 10 min | prod crontab line (pause while prod is stopped; create by hand) |
| `open-issues-digest-staging` | 1 day / 2 h | staging crontab line — see «Open issues digest cron» (create by hand) |
| `open-issues-digest-prod` | 1 day / 2 h | prod crontab line (pause while prod is stopped; create by hand) |
| `token-cleanup-staging` | 1 day / 1 h | staging crontab line — see «Expired token cleanup cron» (create by hand) |
| `token-cleanup-prod` | 1 day / 1 h | prod crontab line (create at prod launch, by hand) |
| `server-disk` | 1 h / 15 min | `scripts/ops/check-disk.sh` — pings only while every disk is below 80 % |
| `server-pm2` | 1 h / 15 min | `scripts/ops/check-pm2.mjs` — pings only if no pm2 app is `errored` or restarted > 3 times since the last run (stopped apps are ignored; deploy restarts are not counted) |
| `server-resources` | 10 min / 5 min | `scripts/ops/check-resources.mjs` every 5 min — pings only while available memory (`MemAvailable`) is ≥ 10 % and the 5-min load average is ≤ 2 × CPU count. So it alerts after ~15 min of trouble, not on a deploy build's short spike. Optional args: `[min-available-%] [max-load-per-cpu]` |
| `db-backup-prod` | 3 h / 1 h | `scripts/ops/backup-prod-db.sh` every 3 h — pings only after the dump and every required upload (Selectel; Yandex once a month) succeeded (set up before real orders) |

The scripts live in the repo under `scripts/ops/`, so every staging deploy updates them on the server. The crontab runs them from the **staging** checkout (always present and current), as the `deploy` user — no sudo needed:

```
5  * * * * /home/deploy/staging/birdwatching_moscow/scripts/ops/check-disk.sh https://incidents.betterstack.com/api/v1/heartbeat/<server-disk-id> >> /home/deploy/ops-checks.log 2>&1
10 * * * * node /home/deploy/staging/birdwatching_moscow/scripts/ops/check-pm2.mjs https://incidents.betterstack.com/api/v1/heartbeat/<server-pm2-id> >> /home/deploy/ops-checks.log 2>&1
*/5 * * * * node /home/deploy/staging/birdwatching_moscow/scripts/ops/check-resources.mjs https://incidents.betterstack.com/api/v1/heartbeat/<server-resources-id> >> /home/deploy/ops-checks.log 2>&1
30 */3 * * * /home/deploy/staging/birdwatching_moscow/scripts/ops/backup-prod-db.sh https://incidents.betterstack.com/api/v1/heartbeat/<db-backup-prod-id> >> /home/deploy/backup-prod-db.log 2>&1
```
- Cron's `PATH` is minimal: if `node` or `pm2` is not found, use full paths (`which node`, `which pm2`) and add `PATH=…` as the first crontab line.
- Test each line by hand first (run the command without `>> …`); a healthy run prints nothing (disk, pm2) or `backup ok: …` (backup).
- `check-pm2.mjs` keeps the previous restart counts in `~/.cache/check-pm2.json`; the first run only records them. Each deploy runs `check-pm2.mjs --deployed <app>` right after `pm2 restart` (in `deploy.yml`), which adds exactly 1 to that app's stored count — so several deploys in one hour no longer look like a crash loop, while crash and memory-limit restarts still count. Before this (2026-12-12), four staging deploys in one hour raised a false `server-pm2` incident.
- Backups: every 3 h the script writes `~/backups/prod-YYYY-MM-DDTHH-MM-<12 random chars>.sql.gz.age` (UTC time, `pg_dump | gzip | age`, encrypted), keeps 2 days of them locally, and deletes leftover `.partial` files after 1 day and old unencrypted `prod-YYYY-MM-DD.sql.gz` after 14 days. `pg_dump` must be installed (`which pg_dump`; it comes with PostgreSQL on this server — otherwise `postgresql-client`, which needs sudo). The monthly Yandex copy is tracked in `~/backups/.yandex-last-month` (the last UTC month with a successful Yandex upload): every run uploads to Yandex until that file holds the current month, so a failed run on the 1st is retried 3 h later. On any failure the script prints `backup failed: …`, does not ping, and keeps the local file — upload it by hand or let the next run produce a new one.
- **Off-site copy (since 2026-12-14):** the VPS is in Selectel **Moscow, ru-7a**, so if that data centre is lost, the local dumps are lost with it. Two off-site copies:
  - **Every dump (every 3 h) → Selectel S3, St Petersburg pool `ru-3`, ice class**, kept 14 days. Ice exists only in `ru-3` and has no minimum storage time.
  - **Once a month → Yandex Object Storage, ice class**, kept 12 months. A second provider, in case the whole Selectel account is lost. Yandex bills ice objects for at least 12 months, so a monthly copy kept a year costs nothing extra — but do **not** send the 3-hourly dumps there.

  | Copy | How often | Kept | Deleted by |
  |---|---|---|---|
  | VPS `~/backups` | every 3 h | 2 days | the backup script |
  | Selectel `ru-3`, glacier class | every 3 h | 14 days | bucket Auto-delete (336 h) |
  | Yandex Object Storage, ice class | 1st of the month | 12 months | lifecycle rule; Object Lock blocks earlier deletion |

  - All dumps are encrypted with `age` before upload (they contain personal data). Only the public key is on the server; the private key lives in the password manager with at least two people.
  - Each bucket has its own upload-only key: the server can upload, but not delete, read or list backups.
  - **Selectel has no versioning and no Object Lock** — on purpose. Object Lock cannot be turned off and needs versioning; with versioning, Auto-delete only moves objects to the old-versions list, and Selectel has no documented way to expire old versions, so they would pile up and be billed forever. Protection there is the upload-only key plus a random part in each file name (the key cannot list the bucket, so names cannot be guessed and overwritten).
  - **Yandex has versioning + Object Lock (governance, 365 days)** — its lifecycle rules can expire old versions. Yandex bills ice objects for at least 12 months, so only the monthly copy goes there.

#### Off-site backup setup (one-time, by hand)

Selectel's panel labels below come from its English docs and may read slightly differently in Russian. "Ice" is called **glacier** at Selectel.

1. **Selectel bucket.** my.selectel.ru → S3 → Buckets → Create bucket: pool **`ru-3`** (St Petersburg; glacier exists only there), name e.g. `bm-db-backups-spb`, type **private**, storage class **glacier** (cannot be changed later), addressing **virtual-hosted** (cannot be changed later), versioning and Object Lock **off**. Then bucket → Configuration → Limits → turn on **Auto-delete = 336 hours** (applies only to objects uploaded after it is on; deletion may lag by a few days).
2. **Selectel upload-only user.** Access control → create a **service user** with role **`s3.bucket.user`** in the bucket's project (this role has no access until a bucket policy grants it). Issue an **S3 key** for it and save the Access Key ID + Secret Key to the password manager at once (the secret is shown once). Copy the service user's **UID** (IAM → Сервисные пользователи, in the user's row). Then bucket page → tab **Политика доступа** → **Создать политику доступа** → **Добавить правило**. The panel is a form, not a JSON editor: access = allow, users = «на пользователей из списка» → the service user, action set = **Произвольный** with `PutObject` and `AbortMultipartUpload` only (the panel has no `ListMultipartUploadParts`; do not pick `ListBucketMultipartUploads` — it is a bucket-level action and the save fails with «Тип ресурса не соответствует выбранным действиям»), resource `<bucket>/*` → **Сохранить**. If the form does not list service users, apply the same policy as JSON via the S3 API with an admin key. Equivalent JSON:
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [{
       "Effect": "Allow",
       "Principal": { "AWS": ["<SERVICE_USER_ID>"] },
       "Action": ["s3:PutObject", "s3:AbortMultipartUpload"],
       "Resource": ["arn:aws:s3:::bm-db-backups-spb/*"]
     }]
   }
   ```
   (`AWS` / `arn:aws` are the S3 protocol's spelling — no Amazon account is involved.) Endpoint `https://s3.ru-3.storage.selcloud.ru`, region `ru-3`.
3. **Yandex bucket.** Object Storage → Create bucket: name e.g. `bm-db-backups-monthly` (unique across Yandex), public access «С авторизацией» for all three options, default storage class **Ледяное**. Then: Безопасность → Версионирование → on; Безопасность → Блокировки объектов → Включить блокировки → default lock for new versions: **Временная управляемая** (governance), **365 days**; Настройки → Жизненный цикл → one rule, empty prefix: expiration **366 days**, noncurrent version expiration **1 day**.
4. **Yandex upload-only account.** Create a service account, grant it **`storage.uploader` on this bucket only** (bucket → access rights, not the whole folder): it can upload and overwrite, not delete; versioning keeps overwritten copies. Create a **static access key** and save it to the password manager. Endpoint `https://storage.yandexcloud.net`, region `ru-central1`.
5. **Check the protection.** With each key, upload a test file, then confirm the key cannot delete, read or list it. On Yandex, also confirm the console refuses to delete the locked test file — neither provider documents whether Object Lock works with the ice class.
6. **Encryption key — on your own computer, never on the server.** Download `age` from github.com/FiloSottile/age/releases, run `age-keygen -o bm-backup-key.txt` (prints `Public key: age1…`). Put the whole file contents into the password manager, share with at least one more person, delete the file. On the server install `age` (`sudo apt install age`, or the Linux binary into `~/bin`). Test: on the server `echo test | age -r age1… > t.age`, copy `t.age` to your computer, `age -d -i <key file> t.age` → prints `test`.
7. **Server env.** Add to the **prod** `.env.production` (the backup script reads it; the app ignores these names), then update both people's local copies the same day:
   ```
   BACKUP_AGE_RECIPIENT=age1…
   SELECTEL_BACKUP_ENDPOINT=https://s3.ru-3.storage.selcloud.ru
   SELECTEL_BACKUP_REGION=ru-3
   SELECTEL_BACKUP_BUCKET=bm-db-backups-spb
   SELECTEL_BACKUP_ACCESS_KEY_ID=…
   SELECTEL_BACKUP_SECRET_ACCESS_KEY=…
   YANDEX_BACKUP_ENDPOINT=https://storage.yandexcloud.net
   YANDEX_BACKUP_REGION=ru-central1
   YANDEX_BACKUP_BUCKET=bm-db-backups-monthly
   YANDEX_BACKUP_ACCESS_KEY_ID=…
   YANDEX_BACKUP_SECRET_ACCESS_KEY=…
   ```

Server tools (done 2026-12-14): `age` v1.4.0 and current `rclone` live in `/home/deploy/bin` — the `apt` versions are too old (old `age` cannot use the post-quantum `age1pq1…` key that `age-keygen` 1.4 creates; old `rclone` does not know `provider=Selectel`, falls back to sending an ACL header and gets `403`). Call them by full path from cron. Upload-only keys need these `rclone` flags, otherwise it tries to check the bucket or the object and gets `403`: `--s3-no-check-bucket --s3-no-head --no-check-dest`. Use `provider=Selectel` for Selectel and `provider=Other` for Yandex.

Restore: [`dev/runbooks/restore-db.md`](runbooks/restore-db.md). Do one restore drill before real orders and then every quarter. Yandex Cloud Backup was considered and rejected: a backup of an external server can only be restored to a Yandex BareMetal server, it is disk-level (not PostgreSQL-aware), and its agent can break on kernel updates.

**pm2 apps and memory limit** — both apps are defined in `ecosystem.config.cjs` (repo root). Next runs directly under `node` with `max_memory_restart: 600M`: pm2 measures memory only for the process it started, so the old `pnpm start` / `bash -c "…"` start commands would have watched the wrapper and never restarted a leaking app. A restart above the limit counts toward `server-pm2` (> 3 restarts per hour → alert). Migrations are no longer run on app start; the deploy workflow runs `prisma migrate deploy` before `pm2 restart`. One-time switch per app (≈ 5 s downtime), from that app's own checkout:
```bash
free -h                                   # both limits + PostgreSQL + a deploy build must fit; adjust MEMORY_LIMIT if RAM is small
cd /home/deploy/staging/birdwatching_moscow              # the staging deploy put ecosystem.config.cjs here
pm2 delete birdwatching && pm2 start ecosystem.config.cjs --only birdwatching
cd /home/deploy/prod/birdwatching_moscow                  # prod: only once the change is on main
pm2 delete birdwatching-prod && pm2 start ecosystem.config.cjs --only birdwatching-prod
pm2 save
pm2 describe birdwatching | grep -E "script path|max memory|exec cwd"   # script path ends in next/dist/bin/next, max memory restart 600M
```
Run `pm2 start` from the checkout of the app being started (prod from the prod folder), so the config matches that branch. `check-pm2.mjs` treats the reset restart counter as a fresh start.

**pm2 log rotation** — without it pm2 logs grow until the disk is full:
```bash
pm2 install pm2-logrotate
pm2 set pm2-logrotate:max_size 20M
pm2 set pm2-logrotate:retain 14
```

### Creating the monitors and heartbeats in one go

`scripts/ops/betterstack-setup.mjs` creates every monitor (section 1–2) and heartbeat (this section) via the BetterStack API. It is idempotent — anything that already exists with the same name is skipped; nothing is edited or deleted. Run it **from your own machine** (the token and staging password must not be stored on the server or in the repo):

```bash
export BETTERSTACK_API_TOKEN=…          # BetterStack → Settings → API tokens (Uptime)
export PROD_URL=https://birdwatching.moscow STAGING_URL=https://<staging-host>
export STAGING_BASIC_USER=… STAGING_BASIC_PASS=…
export PROD_HOME_KEYWORD='…' PROD_WALKS_KEYWORD='…' STAGING_HOME_KEYWORD='…'   # phrases from the page BODY
node scripts/ops/betterstack-setup.mjs --dry-run   # shows what would be created
node scripts/ops/betterstack-setup.mjs             # creates, then prints the heartbeat ping URLs
```
Paste the printed heartbeat URLs into the crontab lines. SSL- and domain-expiry checks need a paid BetterStack plan: on the free plan the script creates the monitors without them and prints a warning. Until then, the certificate is still checked on every request (`verify_ssl`) — an **expired** certificate makes the monitor fail, just without the advance warning. Pause the `prod-*` monitors and the `walk-reminders-prod` heartbeat while production is stopped.

### 4. Log alerts (Telemetry → logs source → Logs to metrics → dashboard chart → Add alert)

The app ships every log record with the fields `level`, `message`, `scope`, `environment` (from `APP_ENV`, e.g. `staging` / `production`). For each alert, add a Boolean metric with a `CASE … END` expression on those fields, chart it filtered to `= 1`, and add a **threshold** alert on the chart. Always filter by `environment` so staging noise doesn't page for production.

**Plan limit:** on the current BetterStack plan an alert's «on data from» window is at most **30 minutes** (longer windows are greyed out). Thresholds below are written for that; the copy on `/admin/alerts` (`lib/admin/alertsContent.ts`) must say the same window.

**Recovery period = the alert's window.** Set each log alert's «Recovery period» to the same length as its «on data from» window (e.g. 30 minutes for a 30-minute window), keep «create a single incident». With a short recovery period (BetterStack's default 1 minute) the incident closes between checks while the events are still inside the window, and the next check opens a **new** incident with a new email — one burst of events turns into an email every 5–10 minutes (seen in the fire drill on «Cron endpoint probing»). Answer alert emails with **Acknowledge**, not Resolve: resolving while the condition still holds also starts a new incident at the next check.

| Alert | Condition | Threshold |
|---|---|---|
| Error spike | `level = 'error'` | > 10 in 5 min (the per-message email alerts collapse a flood into one email) |
| Rate-limit burst (password/code guessing) | `message = 'rate limited'` | > 50 in 10 min |
| Email-code anomaly (one IP requesting codes for many emails) | `message = 'email-code anomaly detected'` | ≥ 1 in 10 min |
| Probing the cron endpoints | `message IN ('unauthorized walk reminders call', 'unauthorized payment reconciliation call', 'unauthorized open issues digest call')` — quoted search: `"unauthorized walk reminders call" OR "unauthorized payment reconciliation call" OR "unauthorized open issues digest call"` | ≥ 2 in 30 min across all three cron routes; a wrong `CRON_SECRET` on the server also triggers it (then every cron run fails and its heartbeat goes red) |
| Robokassa ResultURL broken | `message = 'robokassa result failed validation'` or `message = 'robokassa result signature mismatch'` or `message LIKE 'robokassa result processing failed%'` | ≥ 1 (already emails the alert recipients); context: `invId`. A signature mismatch usually means the hash algorithm or password #2 differs from the cabinet |
| Robokassa IP allowlist stale / probing | `message = 'robokassa result from non-allowlisted IP'` | ≥ 3 in 30 min — if the IPs belong to Robokassa, update `lib/payments/robokassa/allowlist.ts` |
| Payment with no order | `message LIKE 'payment % succeeded but matches no order%'` | ≥ 1 (already emails the alert recipients) |
| Payment needs review | `message LIKE 'payment amount mismatch%'` | ≥ 1 (already emails the alert recipients; this adds a second channel, e.g. Telegram). Fires once per order and mismatch text: repeats of the same flag (ResultURL retries) are logged at `info` as `amount mismatch already flagged for order …` (not matched by this query), and the stuck-payment job no longer re-checks orders that have a `paymentIssue` |
| Admin role change | `message = 'admin action: role changed'` | ≥ 1 — every change; context: `actorId`, `targetUserId`, `fromRole`, `toRole` |
| User blocked / unblocked / deleted | `message IN ('admin action: user blocked', 'admin action: user unblocked', 'admin action: user deleted')` | ≥ 1 (or a daily digest if too noisy); context: `actorId`, `targetUserId`, `targetRole` |
| Admin password guessing | `message = 'admin sign-in: wrong password'` | ≥ 5 in 15 min; context: `userId`, `role`, `flow` (`2fa` / `password`) |
| Email sending failed (login codes, tickets not delivered) | `message = 'mail send failed'` (Explore logs → quoted search `"mail send failed"` → Create alert) | > 0 in 10 min; context: `kind`, `errorName`, `statusCode`, `errorMessage` (addresses redacted). By design **no alert email** — the `mail` logger skips `alertSink`, so this BetterStack alert is the only channel |
| Payment reconciled (ResultURL missed) | `message LIKE 'payment reconciled after missed webhook%'` (quoted search `"payment reconciled after missed webhook"`) | ≥ 1 (already emails the alert recipients, one email per order); context: `orderId`, `invId`, `amountKopecks` |
| Browser errors spike (login / checkout) | `message LIKE 'client error on%'` (quoted search `"client error on"`) | ≥ 10 in 10 min; context: `page`, `source`, `errorMessage`, `stack`, `userAgent` (redacted). A signed-in buyer's widget failure is logged separately as error `checkout widget failed` (alert email) |
| Walk oversold | `message LIKE 'walk oversold: order%'` (quoted search `"walk oversold"`) | ≥ 1 (already emails the alert recipients, one email per order); context: `orderId`, `walkId`, `capacity`, `paidTickets`, `minutesLate`. The order stays `PAID` with tickets issued and `Order.paymentIssue` set — a human decides (other date or manual refund in the Robokassa cabinet) |

Audit log events (warning level — shipped to BetterStack, no alert email; ids only, never emails or passwords):
- `admin:audit` scope (`app/admin/users/_actions.ts`): `admin action: role changed | user blocked | user unblocked | user deleted`, written only after the DB change succeeded. Role changes are also kept in the `RoleChangeLog` table.
- `admin:audit` scope (`app/admin/alerts/_actions.ts`): `admin action: alert recipients changed` (`actorId`, `oldCount`, `newCount`); `admin action: test alert email sent` (`actorId`, `recipientCount`) after «Отправить тестовое письмо» on `/admin/alerts` was accepted by Postbox — also the quickest probe that the BetterStack log pipeline works (find it in Live tail); `admin action: test alert email not sent` (`actorId`, `reason`: `not-configured` / `no-recipients` / `send-failed`). The test mail itself goes straight to Postbox, never through `alertSink`; a provider refusal is additionally logged by the mail logger as `mail send failed` (fires «Email sending failed»).
- `admin:audit` scope (`app/admin/orders/_actions.ts`): `admin action: payment issue resolved` (`actorId`, `orderId`) when an ADMIN/SUPERADMIN marks `Order.paymentIssue` resolved on `/admin/orders/[id]`. The comment is stored on the order (`paymentIssueResolution`), never logged.
- `security:admin-auth` scope (`lib/auth/authorize.ts`): `admin sign-in: wrong password` for both the 2FA and the password flow. Blocked or reset-required accounts are rejected before the password check and are not logged here.

### 5. Email deliverability (Yandex Cloud console → Postbox)

Watch bounce and complaint rates. If they grow, Postbox can suspend sending — then login codes, purchase emails, reminders **and** the app's alert emails all stop. Set a Yandex Monitoring alert on the Postbox bounce/complaint metrics, or review them weekly.

### 6. Deploys and dependencies (GitHub)

- Failed workflow runs email the person who triggered them. Each team member: GitHub → Settings → Notifications → **Actions: «Only notify for failed workflows»**.
- Dependabot security alerts: repository → Settings → Code security → make sure at least one maintainer receives them.
- Daily dependency audit (`.github/workflows/dependency-audit.yml`, 09:00 Moscow): runs `pnpm audit --prod --audit-level=high` on `main` (what is in production). On failure it opens the issue «Vulnerable production dependencies», or comments on it while it stays open. Fix on a branch from `staging`, then update `main`, then close the issue. Run it by hand from the Actions tab (Run workflow).

---

## Production environment (.env.production)

Required variables that differ from the defaults:

```
APP_URL="https://birdwatching.moscow"
AUTH_URL="https://birdwatching.moscow"
```

`APP_URL` controls:
- robots.txt: only allows indexing when set to `https://birdwatching.moscow`
- sitemap.xml base URL
- the stub payment page URL; the Robokassa cabinet's ResultURL / SuccessURL / FailURL are built from it

**Copies of the secrets.** The server is not the only place `.env.production` (prod and staging) may exist: **at least two people on the team keep a current local copy** (e.g. in a password manager, never in the repo, chats or email). Without it, a lost server means re-issuing every key (Robokassa, Postbox, S3, Auth, BetterStack) before the site can come back — and without the backup encryption key the off-site dumps cannot be decrypted. Whoever changes a value on the server updates both copies the same day.

---

## Production launch checklist

The server-side steps for production, collected from the sections above. Do them after the launch code is on `main` and the prod deploy has run, as `deploy`.

1. **Start prod from `ecosystem.config.cjs`.** `birdwatching-prod` still runs from the old `bash -c "PORT=3001 pnpm start"` definition, under which pm2's 600M memory limit never applies (see «pm2 apps and memory limit»). Run it from the **prod** folder, so the config matches `main`:
   ```bash
   cd /home/deploy/prod/birdwatching_moscow
   ls ecosystem.config.cjs                               # the prod deploy brought it
   pm2 delete birdwatching-prod
   pm2 start ecosystem.config.cjs --only birdwatching-prod
   pm2 save
   pm2 describe birdwatching-prod | grep -E "script path|exec cwd|max memory"
   #   …/prod/birdwatching_moscow/node_modules/next/dist/bin/next, exec cwd …/prod/…, 629145600
   ss -ltn | grep 3001
   ```
2. **`.env.production` in the prod folder:** `APP_URL`/`AUTH_URL` (above), `APP_ENV=production`, the `bm-production` `LOGTAIL_TOKEN` + `LOGTAIL_INGESTING_HOST`, `ALERT_EMAIL` (shared inbox), and a `CRON_SECRET` different from staging («Walk reminder cron → Production setup»). Then `pm2 restart birdwatching-prod --update-env`. Save the finished file locally with at least two team members («Copies of the secrets»).
3. **Crontab lines for prod:** walk reminders («Production setup»), payment reconciliation, open issues digest, expired token cleanup (port `3001`, `-prod` header file and logs), DB backup every 3 h (`30 */3 * * *`, §3 Heartbeats; run it once by hand first → `backup ok: … uploaded: selectel, yandex`). Test the token cleanup once by hand first (`curl … http://127.0.0.1:3001/api/cron/cleanup-expired-tokens` with `.cron-walk-reminders-prod` → `200` and counts).
4. **BetterStack:** resume the `prod-*` monitors, `walk-reminders-prod` and `db-backup-prod` (change it to period 3 h / grace 1 h first); create `payment-reconcile-prod`, `open-issues-digest-prod` and `token-cleanup-prod`; set up the log alerts (§4) on the `bm-production` source. `server-disk`, `server-pm2` and `server-resources` already cover the whole server — nothing to add for prod.

## Local development

See [`docs/developer-guide.en.md`](../docs/developer-guide.en.md) §3. Only PostgreSQL (Docker) is needed; email and payments run in skip/stub mode with no additional setup.
