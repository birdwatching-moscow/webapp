# Infrastructure

Services required to run the project. Credentials (passwords, keys, server IP) are stored outside the repository — in the team password manager.

---

## Selectel VPS

**Role:** the server that runs the application.

The project is deployed on a VPS, not a serverless platform. This means:
- no function execution time limits
- long-running background tasks are fine (e.g. certificate generation via Puppeteer)

**Configured outside the repo:** IP address, SSH key, nginx config, systemd unit for the app process.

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

SMTP gateway: `postbox.cloud.yandex.net:587` (STARTTLS). The host is hardcoded in `lib/constants.ts` and requires no env configuration.

A verified sender domain is required — add DKIM and SPF DNS records via the Yandex Cloud console.

**Getting credentials:**
```bash
yc iam api-key create --scope yc.postbox.send
# id     → POSTBOX_SMTP_USER
# secret → POSTBOX_SMTP_PASSWORD
```

**Env variables:**
```
POSTBOX_SMTP_USER=        # id from api-key create
POSTBOX_SMTP_PASSWORD=    # secret from api-key create
POSTBOX_FROM_ADDRESS=     # verified sender address
POSTBOX_FROM_NAME=Птицы Москвы
```

**Local development:** if `POSTBOX_SMTP_USER` is unset, `sendMail()` skips silently — no error.

---

## YooKassa

**Role:** payment processing. Uses the embedded widget (not a redirect to a hosted page).

The app runs in one of two modes, switched via env:

| Mode | Behaviour |
|---|---|
| `stub` (default) | Full payment flow with no real YooKassa API calls |
| `live` | Real payments; missing required variables throw at startup |

**Env variables:**
```
YOOKASSA_MODE=stub           # or live
YOOKASSA_SHOP_ID=            # required in live
YOOKASSA_SECRET_KEY=         # required in live
YOOKASSA_RECEIPT_ENABLED=true
YOOKASSA_VAT_CODE=           # required in live when receipts are enabled (54-FZ)
```

Widget docs: https://yookassa.ru/developers/payment-acceptance/integration-scenarios/widget/basics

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
| Job crashed, reminder send failed, `CRON_SECRET` missing | Error alert email to `ALERT_EMAIL` (`lib/alertSink.ts`, max one per error per 5 min). Caveat: the alert also goes through Postbox, so a Postbox outage hides it. **Also** caught by the heartbeat. |
| Wrong secret (401) | Warning in the logs (BetterStack if `LOGTAIL_TOKEN` is set) — no email. Caught by the heartbeat. |
| App down / 502 / connection refused, cron not running, server rebooted, crontab line removed | Only the heartbeat — the app is never reached, so it cannot report anything. |

**Heartbeat (dead man's switch).** Each cron line pings a BetterStack heartbeat URL **only if the call returned 2xx** (`--fail-with-body` turns 4xx/5xx into a failure while still writing the response to the log, and `&&` skips the ping). If no ping arrives within period + grace, BetterStack alerts.

1. BetterStack → Uptime → Heartbeats → *Create heartbeat*: period **1 hour**, grace **15 minutes**, choose the alert recipients (email/Telegram). One heartbeat per environment (`walk-reminders-staging`, `walk-reminders-prod`).
2. Copy its URL (`https://uptime.betterstack.com/api/v1/heartbeat/<id>`) into the crontab line — see the crontab steps below. The URL is not secret-critical (it can only report "alive"), but keep it out of the repo anyway.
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
   0 * * * * curl -sS --fail-with-body -X POST -w "\n" -H @/home/deploy/.cron-walk-reminders http://127.0.0.1:3000/api/cron/walk-reminders >> /home/deploy/cron-walk-reminders.log 2>&1 && curl -fsS -m 10 https://uptime.betterstack.com/api/v1/heartbeat/<staging-heartbeat-id> > /dev/null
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

0. **Make sure prod listens on 3001.** `next start` defaults to 3000 and `PORT` cannot be set in `.env` (Next.js reads it before loading env files), so it must be in the pm2 start command. One-time setup (the deploy workflow's `pm2 restart birdwatching-prod` keeps it):
   ```bash
   pm2 delete birdwatching-prod
   pm2 start bash --name birdwatching-prod --cwd /home/deploy/prod/birdwatching_moscow -- -c "PORT=3001 pnpm start"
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
   0 * * * * curl -sS --fail-with-body -X POST -w "\n" -H @/home/deploy/.cron-walk-reminders-prod http://127.0.0.1:3001/api/cron/walk-reminders >> /home/deploy/cron-walk-reminders-prod.log 2>&1 && curl -fsS -m 10 https://uptime.betterstack.com/api/v1/heartbeat/<prod-heartbeat-id> > /dev/null
   ```
   `crontab -l` should then show two lines: staging (`:3000`, `.cron-walk-reminders`) and production (`:3001`, `.cron-walk-reminders-prod`).

Calling `127.0.0.1` directly works whether or not nginx protects the production domain, and keeps the request on the server.

The job runs at the top of every hour and relies on that cadence. The server time zone does not matter — all reminder timing is computed in absolute time / Europe/Moscow.

**Timing:** for «за N дней» the reminder goes out in the run one hour before exactly N×24h before the start, and never later than 24h before the start. Orders paid after that moment get no reminder. Each (order, walk) gets at most one reminder (`OrderItem.reminderSentAt`); a failed send is retried by the next hourly run while still inside the window.

**Local development:** with `POSTBOX_KEY_ID` unset, sends count as failed and nothing is marked as sent. Trigger manually with `curl -X POST -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/walk-reminders` (set `CRON_SECRET` in `.env.local` first).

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
- ЮKassa return_url in payments

---

## Local development

Only one service needs to be running:

```bash
docker compose up -d   # starts PostgreSQL
pnpm dev
```

Email and payments work in stub/skip mode with no additional setup.
