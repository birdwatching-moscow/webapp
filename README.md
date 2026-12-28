# Birdwatching Moscow

Website of [Birdwatching Moscow](https://birdwatching.moscow): birdwatching walks in Moscow with online ticket sales, expeditions, the BirdID course, private events, gift certificates, and an admin panel for the team.

Next.js 16 · React 19 · TypeScript · PostgreSQL + Prisma 7 · Auth.js · Robokassa · Yandex Cloud (Postbox, Object Storage) · Selectel VPS

## Quick start

Requirements: Node.js LTS, pnpm, Docker.

```bash
docker compose up -d                 # PostgreSQL on localhost:5432
pnpm install
cp .env.example .env.local           # fill DATABASE_URL and AUTH_SECRET
set -a; source .env.local; set +a    # the Prisma CLI reads DATABASE_URL from the shell
pnpm exec prisma generate
pnpm exec prisma migrate dev
pnpm exec prisma db seed             # test walks, expeditions and an admin user
pnpm dev                             # http://localhost:3000
```

Payments run in stub mode and emails are skipped until you configure them — see the [developer guide](docs/developer-guide.en.md#3-local-setup).

## Commands

Always use the pnpm scripts — `pnpm dev` and `pnpm build` add `--webpack`, which the CSP setup needs.

| Command | What it does |
|---|---|
| `pnpm dev` | Development server |
| `pnpm build` | Production build |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | TypeScript check |
| `pnpm test` / `pnpm test:run` | Vitest (watch / once) |
| `pnpm test:coverage` | Coverage report |
| `pnpm exec playwright test` | E2E tests (local run: [developer guide §12](docs/developer-guide.en.md#12-tests)) |
| `pnpm perf:*` | Load tests — read [`perf/README.md`](perf/README.md) first |

## Documentation

| I want to… | Read |
|---|---|
| Understand how the project works | Developer guide: [English](docs/developer-guide.en.md) · [Русский](docs/developer-guide.ru.md) |
| Explain the site to a non-technical person | `/admin/help` in the app → «Как устроен сайт», «Работа с разработчиками» (Russian) |
| Know the team's process and code rules | [`CLAUDE.md`](CLAUDE.md) |
| Set up a server or deploy by hand | [`DEPLOY.md`](DEPLOY.md) |
| Configure services, cron, monitoring, backups | [`dev/infrastructure.md`](dev/infrastructure.md) |
| Restore the database | [`dev/runbooks/restore-db.md`](dev/runbooks/restore-db.md) |
| See what has been built | [`dev/features/features-history.md`](dev/features/features-history.md) |
| Read a feature's spec | [`dev/specs/`](dev/specs/) |
| Run load tests | [`perf/README.md`](perf/README.md) |
| Follow the design system | [`design.md`](design.md), [`figma.md`](figma.md) |
| Work in the admin panel, answer customers | `/admin/help` in the app (instructions per section, FAQ with customer questions) |

## Branches

Work in a feature branch → PR into `staging` (CI with E2E + deploy to the staging server + staging smoke) → `staging` is merged into `main` by hand → production deploy. Details: [developer guide §11](docs/developer-guide.en.md#11-environments-branches-deployment).
