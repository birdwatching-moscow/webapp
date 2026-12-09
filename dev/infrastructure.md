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

If `CRON_SECRET` is unset the route returns 500 `{"error":"Not configured"}` and sends nothing. A wrong or missing `Authorization` header returns 401 `{"error":"Unauthorized"}`. Success returns 200 `{"sent":…,"skipped":…,"failed":…}`.

### Staging setup (as configured)

> These instructions describe the **staging** app. Production needs the same steps with its own app folder, port, secret file and log file.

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
   0 * * * * curl -fsS -X POST -H @/home/deploy/.cron-walk-reminders http://127.0.0.1:3000/api/cron/walk-reminders >> /home/deploy/cron-walk-reminders.log 2>&1
   ```
   Check with `crontab -l` and, after the next full hour, `tail /home/deploy/cron-walk-reminders.log`.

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
