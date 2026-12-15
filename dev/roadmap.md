# Roadmap

What is built, and what is still open. Details of finished work: [`features/features-history.md`](features/features-history.md) and [`specs/`](specs/). How things work: [`docs/developer-guide.en.md`](../docs/developer-guide.en.md).

Last reviewed: 2026-12-15 (checked against the code).

---

## Done

**Public site**
- Home page, walks list and walk pages, expeditions list and pages, private events (parks, lectures, consultations), BirdID, book, about, partners, media, FAQ, certificates (info page), offer (`/oferta`)
- Header, footer, mobile menu, cookie consent banner
- Request forms (expedition, private events, certificate, question) → admin «Заявки» + emails
- SEO basics: `app/sitemap.ts`, `app/robots.ts` (indexing only on the production URL), page metadata

**Accounts and purchase**
- Passwordless sign-in and registration by email code; admin sign-in with code + password, first-login password, password reset
- Ticket purchase: walk page → sign-in inside the purchase popup → ЮKassa widget (stub mode for development) → tickets in the profile + email
- Seat holds (15 min) with row locks; oversell and amount-mismatch detection; payment reconciliation cron
- Profile: future and past walks, ticket pages
- Walk reminder emails

**Admin panel**
- Walks, expeditions, BirdID, team, FAQ (with reordering), requests, orders («Покупки», payment issues, order lookup), users (roles, block, delete — SUPERADMIN), alert recipients, help page
- Image upload to Yandex Object Storage; Excel exports (walks, requests, users)

**Security and operations**
- CSP with nonces, security headers, rate limiting (in-memory)
- Session revocation (`sessionVersion`)
- CI (lint, typecheck, tests, build, audit), Dependabot, E2E on staging, k6 load tests
- BetterStack logs, uptime monitors, heartbeats; the app's own alert emails; open issues digest; expired token cleanup
- Server checks (disk, pm2, memory/CPU), pm2 memory limit, swap
- Encrypted DB backups every 3 h, off-site copies (Selectel ru-3 + Yandex monthly), restore runbook

---

## Open

### Before real payments (production launch)

1. **Receipts / how payments are accepted.** The merchant pays the self-employed tax (НПД); «Чеки от ЮKassa» is only for companies and ИП, and ЮKassa ended its self-employed receipt service on 29.12.2025. Decide with ЮKassa (and an accountant): register as ИП, issue receipts in «Мой налог», or another provider. Then set `YOOKASSA_MODE=live` and the receipt variables. See `dev/infrastructure.md` «YooKassa».
2. **Webhook IP allowlist is incomplete** — `lib/payments/yookassa/allowlist.ts` lists single addresses instead of ЮKassa's CIDR ranges and misses `77.75.154.128/25` and `2a02:5180::/32`. Match by range.
3. **Webhook authenticity: check the payment status.** ЮKassa does not sign notifications; its docs recommend the IP check **and** reading the payment's current status (`GET /v3/payments/{id}`) before acting on it. The webhook currently trusts the notification body after the IP check. (The old roadmap item «HMAC verification» was wrong — there is no signature.)
4. **Production launch checklist** in `dev/infrastructure.md`: prod pm2 from `ecosystem.config.cjs`, prod `.env.production`, prod crontab lines, BetterStack prod monitors/heartbeats/log alerts.
5. **One DB restore drill** (`dev/runbooks/restore-db.md`), then every quarter.
6. **Alerting, manual part:** fire drill, Telegram channel for alerts, Postbox bounce/complaint monitoring.
7. **Cross-browser smoke test** of home, walks, walk purchase, profile, login in Chrome, Safari, Yandex Browser.
8. **Check security headers on the live site** (securityheaders.com).

### Features

- **Gift certificates online:** purchase on the site, image with a unique code by email and in the profile, balance and partial use for walks, adding a certificate to the profile by code, admin section (state, manual redemption for expeditions, refunds). Valid 1 year; by law the unused balance must be refundable on request (to the buyer or the recipient), also after expiry. Spec not written yet; the admin part does not depend on the payment decision.
- **PDF of the book** on `/book`.
- **Yandex.Metrica** counter (not added).
- **Open Graph image** for link previews (no default image yet).
- **Route-level loading states** for public pages (admin lists have them).

### Housekeeping

- Rotate the staging basic-auth password.
- Run the performance smoke against staging (spec `performance-testing`, SC12).
- Remove the `typescript` ignore in `.github/dependabot.yml` once typescript-eslint supports TypeScript 7.

### Not planned

- QR codes on tickets — tickets are pages on the site (`/tickets/<id>`); revisit only if guides need to scan them.
