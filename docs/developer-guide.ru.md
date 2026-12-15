# Birdwatching Moscow — руководство для разработчиков

> English version: [developer-guide.en.md](developer-guide.en.md). Содержание двух файлов должно совпадать — меняете один, меняйте второй в том же PR.

Это точка входа для разработчиков. Здесь описано, как устроен проект и где лежат подробные документы. Сами документы здесь не повторяются: настройка сервера, строки crontab, мониторинг и бэкапы описаны в [`dev/infrastructure.md`](../dev/infrastructure.md).

---

## 1. Что это за проект

Сайт Birdwatching Moscow (birdwatching.moscow): прогулки по наблюдению за птицами в Москве, экспедиции, курс BirdID, частные мероприятия, подарочные сертификаты и админка для команды.

Что может посетитель:
- смотреть прогулки и **покупать билеты онлайн** (виджет оплаты ЮKassa);
- смотреть экспедиции, частные мероприятия и курс BirdID и **оставлять заявку** (без онлайн-оплаты — команда отвечает по почте);
- входить по одноразовому коду из письма и видеть свои билеты в профиле.

Что может команда в админке (`/admin`):
- создавать и публиковать прогулки, экспедиции, BirdID, гидов, FAQ;
- работать с заявками, заказами и проблемными оплатами;
- управлять пользователями и ролями (только SUPERADMIN) и получателями писем об ошибках.

---

## 2. Технологии

| Область | Технология |
|---|---|
| Фреймворк | Next.js 16 (App Router), React 19, TypeScript |
| База данных | PostgreSQL, Prisma 7 (генератор `prisma-client` → `generated/prisma`, драйвер-адаптер `@prisma/adapter-pg`) |
| Авторизация | Auth.js (NextAuth v5), Credentials-провайдеры, JWT-сессии |
| Оплата | ЮKassa, встроенный виджет; режим `stub` для разработки |
| Почта | Yandex Cloud Postbox (SES-совместимый API, `@aws-sdk/client-sesv2`) |
| Файлы | Yandex Object Storage (S3-совместимое, `@aws-sdk/client-s3`) |
| Валидация | Zod |
| Стили | Обычный CSS / CSS Modules, mobile-first |
| Тесты | Vitest + Testing Library (unit/интеграционные), Playwright (E2E), k6 (нагрузочные) |
| Логи и мониторинг | BetterStack (логи, uptime, heartbeat), собственные письма об ошибках |
| Хостинг | Selectel VPS, nginx, pm2 |
| Пакетный менеджер | pnpm |

---

## 3. Локальный запуск

Нужны: Node.js LTS, pnpm, Docker.

```bash
docker compose up -d          # PostgreSQL на localhost:5432
pnpm install
cp .env.example .env.local     # заполнить DATABASE_URL, AUTH_SECRET; остальное можно оставить пустым
set -a; source .env.local; set +a   # для Prisma CLI: см. примечание ниже
pnpm exec prisma generate
pnpm exec prisma migrate dev
pnpm exec prisma db seed       # тестовые данные: прогулки, экспедиции, пользователь-админ
pnpm dev                       # http://localhost:3000
```

Локальная база: `localhost:5432`, база `birdwatching_moscow`, пользователь `postgres`, пароль `devpassword` (см. `docker-compose.yml`).

Примечание: `prisma.config.ts` загружает только `.env.production` (файл, который используется на серверах). Локально такого файла нет, поэтому Prisma CLI берёт `DATABASE_URL` из окружения терминала — отсюда строка `source .env.local` (Git Bash / macOS / Linux) в том же терминале. Next.js читает `.env.local` сам. Не запускайте `pnpm build`, если в терминале задан `NODE_ENV=development`, — сборка падает.

Без дополнительной настройки:
- **оплата** работает в режиме `YOOKASSA_MODE=stub`: при оформлении открывается тестовая страница оплаты `/dev/yookassa/<paymentId>`, где выбираете «оплачено» или «отказ». Локально задайте `YOOKASSA_VERIFY_IP=false`, чтобы тестовый webhook принимался;
- **письма** не отправляются (`POSTBOX_KEY_ID` пустой): отправка пропускается и пишется в лог.

Seed создаёт пользователя ADMIN с паролем для разработки — см. `prisma/seed.ts`.

### Команды

Всегда используйте скрипты pnpm: `pnpm dev` и `pnpm build` передают `--webpack`. Прямой запуск `next dev` / `next build` использует Turbopack, который ломает CSP nonce ([vercel/next.js#96063](https://github.com/vercel/next.js/issues/96063)).

```bash
pnpm dev             # сервер разработки
pnpm build           # production-сборка
pnpm lint            # ESLint (включая eslint-plugin-security)
pnpm typecheck       # tsc --noEmit
pnpm test            # Vitest в режиме наблюдения
pnpm test:run        # Vitest один раз (как в CI)
pnpm test:coverage   # отчёт о покрытии
pnpm e2e:seed        # тестовые данные E2E в локальную базу (см. §12)
```

---

## 4. Структура репозитория

```
app/
  (site)/            публичный сайт: главная, прогулки, экспедиции, birdid, private-*, certificates, faq, profile, checkout
  (site)/(auth)/     вход, регистрация, сброс пароля админа (скрытый путь)
  admin/             админка: walks, expeditions, birdid, team, faq, requests, orders, users, alerts, help
  api/               route handlers: auth, checkout, webhook оплаты, orders, requests, admin, cron, client-errors
  tickets/[id]/      страница билета (только владелец)
components/          React-компоненты (один на файл)
lib/                 бизнес-логика: auth, payments, mail, jobs, admin, validation, rate limit, логирование
lib/api/             HTTP-слой (валидация, обёртка rate limit, авторизация cron, axios-клиенты)
hooks/               пользовательские хуки
types/               TypeScript-типы
utils/               небольшие общие функции
prisma/              schema.prisma, миграции, seed.ts
generated/prisma/    сгенерированный клиент Prisma (не редактировать)
scripts/ops/         серверные скрипты: проверки диска/pm2/ресурсов, бэкап БД, настройка BetterStack
__tests__/           тесты Vitest
e2e/                 тесты Playwright (Page Object Model)
perf/                нагрузочные тесты k6
dev/                 спеки, учёт фич, инфраструктура, runbooks
docs/                это руководство (на английском и русском)
```

Соглашения (полный список — в [`CLAUDE.md`](../CLAUDE.md)): без `any`; именованные экспорты; без магических чисел; по умолчанию Server Components, `'use client'` только когда нужно; в запросах Prisma `select` только используемых полей; без inline-стилей; CSS mobile-first с брейкпоинтами `min-width`; анимировать только `transform` и `opacity`.

---

## 5. Модель данных

Схема: [`prisma/schema.prisma`](../prisma/schema.prisma). Основные модели:

| Модель | Назначение |
|---|---|
| `User` | Аккаунт. `role`: `USER` / `ADMIN` / `SUPERADMIN`. У обычных пользователей `passwordHash` пустой (они входят по коду из письма). Уникальность email — частичный индекс `WHERE "deletedAt" IS NULL` (мягкое удаление). `sessionVersion` делает JWT недействительными после сброса пароля или блокировки |
| `Walk`, `TicketType` | Прогулка и её типы билетов (цена, количество мест). Статус `DRAFT` / `ACTIVE` / `PAST` / `CANCELLED` / `DELETED` |
| `Expedition`, `ExpeditionDay`, `ExpeditionTicketType` | Экспедиция с программой по дням. Онлайн не продаётся |
| `BirdId`, `BirdIdTicketType` | Курс BirdID (одна запись); запись через внешнюю форму (`formUrl`) |
| `TeamMember` | Гиды; связаны с прогулками, экспедициями, BirdID |
| `Order`, `OrderItem`, `Ticket` | Покупка билетов на прогулки (см. §7) |
| `Request` | Заявки с форм сайта: экспедиция, сертификат, вопрос, частная прогулка/консультация/лекция |
| `LoginCode`, `AdminLoginChallenge`, `PasswordResetToken` | Одноразовые данные для входа; ежедневно чистятся cron-задачей |
| `RoleChangeLog` | История смены ролей |
| `AlertRecipient` | Кто получает письма об ошибках сайта (редактируется на `/admin/alerts`) |

Цены хранятся в **копейках** (`Int`). Даты — `timestamptz`; отображение и время напоминаний считаются по Europe/Moscow (`lib/moscowTime.ts`).

Миграции: локально `pnpm exec prisma migrate dev --name <name>`; на серверах deploy выполняет `prisma migrate deploy`. Некоторые ограничения написаны сырым SQL внутри миграций (например, частичный уникальный индекс на `User.email`) — перед изменением таких полей смотрите папку миграций.

---

## 6. Авторизация и роли

Auth.js v5 с тремя Credentials-провайдерами (`lib/auth.ts`), JWT-сессии на 14 дней (`SESSION_MAX_AGE_SECONDS`).

- **Обычные пользователи** без пароля. Вход: email → 4-значный код в письме (действует 5 минут, 5 попыток) → сессия. Регистрация устроена так же, плюс имя.
- **ADMIN / SUPERADMIN**: код из письма, затем пароль (не короче 16 символов). При первом входе, когда `passwordHash` пустой, пользователь задаёт пароль (`/api/auth/set-initial-password`). Страницы сброса пароля находятся по неочевидному пути (`/api/auth/8qfzgof9uev06a/...`).
- **Права:** обе админские роли управляют контентом, заявками и заказами. Только SUPERADMIN управляет пользователями (роли, блокировка, удаление) и получателями писем об ошибках. Последнего активного SUPERADMIN нельзя понизить или заблокировать.
- **Отзыв сессий:** JWT нельзя удалить, поэтому при каждом запросе `sessionVersion` из токена сравнивается с базой; сброс пароля или блокировка увеличивают его.
- **Как сделать человека админом:** SUPERADMIN меняет роль на `/admin/users/<id>`. Пользователь без пароля задаёт его при следующем входе.

`middleware.ts` (обязательно оставить `runtime: 'nodejs'`, нельзя переименовывать в `proxy.ts`):
- ставит CSP с nonce на каждый запрос;
- перенаправляет неавторизованных с `/profile`, `/tickets`, `/admin`;
- перенаправляет не-админов с `/admin`.

Страницы, которым нужен свежий CSP nonce (`/login`, группа `(auth)`), используют `export const dynamic = 'force-dynamic'`.

Rate limit хранится в памяти процесса (`lib/rateLimit.ts`, без Redis): шаги входа, отправка кодов, checkout, отчёты об ошибках браузера, тестовое письмо об ошибке.

---

## 7. Покупка (билеты на прогулки)

```
/walks/<slug> → POST /api/checkout → виджет ЮKassa → webhook → билеты + письмо
```

1. **Checkout** (`app/api/checkout/route.ts`, только для вошедших). В одной транзакции: блокировка строки `Walk` (`SELECT … FOR UPDATE`), подсчёт проданных билетов плюс мест, удерживаемых неоплаченными и не истёкшими заказами, отказ с `409`, если мест нет, создание `Order` в статусе `PENDING` с `expiresAt = сейчас + 15 мин` (`PAYMENT_HOLD_MINUTES`).
2. **Платёж** создаётся в ЮKassa с `idempotenceKey = order.id`; заказ переходит в `AWAITING_PAYMENT`. Браузер получает `confirmationToken` для виджета. Если ЮKassa отвечает ошибкой, бронь снимается (`FAILED`).
3. **Результат.** Webhook (`app/api/payments/yookassa/webhook/route.ts`: IP отправителя должен входить в диапазоны ЮKassa, а в режиме `live` платёж перечитывается из API ЮKassa вместо того, чтобы доверять телу уведомления) и cron-сверка вызывают один и тот же автомат состояний: `lib/payments/applyPaymentResult.ts`. Он идемпотентен: блокирует заказ, ничего не делает, если тот уже `PAID`, проверяет сумму, ставит `PAID`, создаёт по одному `Ticket` на место и после коммита отправляет письмо `order-paid`.
4. **Проблемы помечаются, а не отклоняются.** Несовпадение суммы или перепродажа (оплата пришла после окончания брони) записывают `Order.paymentIssue`, пишут ошибку в лог (письмо об ошибке) и показывают заказ в разделе «Требуют проверки» на `/admin/orders`. Админ закрывает проблему там же с комментарием.

Статусы заказа: `PENDING` → `AWAITING_PAYMENT` → `PAID` / `FAILED` / `EXPIRED`. Истечение вычисляется при чтении (`expiresAt`), отдельной задачи для него нет.

Режимы ЮKassa (`lib/env.ts`): `YOOKASSA_MODE=stub` (по умолчанию; без внешних запросов) или `live` (нужны `YOOKASSA_SHOP_ID`, `YOOKASSA_SECRET_KEY`; без них приложение не запускается). Чеки (54-ФЗ) отправляются при `YOOKASSA_RECEIPT_ENABLED=true`. **Перед включением live уточните настройку чеков в ЮKassa** — правильная настройка зависит от юридического статуса продавца (компания / ИП / самозанятый).

PDF у билетов нет: каждый билет — страница `/tickets/<id>`, видна владельцу, собрана из полей прогулки «Информация в билете».

---

## 8. Письма

Все письма отправляются через `lib/mail.ts` (`sendMail({ kind, to, data })`). Виды: `welcome`, `login-code`, `password-reset`, `order-paid`, `walk-reminder`, `contact-request` (команде), `contact-confirmation` (отправителю), `error-alert`, `alert-recipients-changed`, `alert-test`, `open-issues-digest`.

Без `POSTBOX_KEY_ID` ничего не отправляется (один раз пишется в лог `mail not configured`). Неудачная отправка пишется в лог как `mail send failed`; этот лог не вызывает письмо об ошибке (оно ушло бы через ту же сломанную почту).

---

## 9. Фоновые задачи

| Задача | Как запускается | Что делает |
|---|---|---|
| Закрытие прошедших событий | внутри приложения, каждые 15 мин (`instrumentation.ts`) | Переводит закончившиеся прогулки/экспедиции из `ACTIVE` в `PAST` |
| Напоминания о прогулках | crontab сервера, каждый час → `/api/cron/walk-reminders` | Отправляет напоминание за N дней до прогулки |
| Сверка оплат | crontab, каждые 10 мин → `/api/cron/reconcile-payments` | Спрашивает ЮKassa о заказах, по которым не пришёл webhook |
| Сводка проблемных оплат | crontab, ежедневно в 09:00 МСК → `/api/cron/open-issues-digest` | Присылает письмо с незакрытыми проблемами оплаты |
| Очистка устаревших кодов | crontab, ежедневно → `/api/cron/cleanup-expired-tokens` | Удаляет старые коды входа и токены |
| Проверки сервера, бэкап БД | crontab → `scripts/ops/*` | Диск, pm2, память/CPU, зашифрованный дамп БД каждые 3 ч |

Cron-маршруты требуют `Authorization: Bearer $CRON_SECRET` и вызываются на `127.0.0.1` (не через nginx). Каждая строка crontab пингует heartbeat в BetterStack только при успехе. Точные строки и настройка: [`dev/infrastructure.md`](../dev/infrastructure.md).

---

## 10. Логи, алерты, мониторинг

- Используйте `createAppLogger('<scope>')` (`lib/appLogger.ts`). Каждая запись уровня **error** уходит письмом получателям алертов (`lib/alertSink.ts`, не чаще одного письма на одно сообщение в 5 мин) и, если задан `LOGTAIL_TOKEN`, отправляется в BetterStack.
- Алерты BetterStack срабатывают по тексту `message` в логе — **не меняйте тексты логов без необходимости**; список запросов алертов — в `dev/infrastructure.md` §4, описания для админов — в `lib/admin/alertsContent.ts` (покрыто тестами).
- Никогда не пишите в лог email, пароли, токены и не используйте имя поля `message` внутри объекта контекста.
- Ошибки браузера на входе и оплате отправляются на `/api/client-errors`.

---

## 11. Окружения, ветки, деплой

| Окружение | Ветка | Папка на сервере | Приложение pm2 | Порт |
|---|---|---|---|---|
| Локальное | любая | — | — | 3000 |
| Staging (за basic auth) | `staging` | `/home/deploy/staging/birdwatching_moscow` | `birdwatching` | 3000 |
| Production (birdwatching.moscow) | `main` | `/home/deploy/prod/birdwatching_moscow` | `birdwatching-prod` | 3001 |

Оба окружения работают на одном VPS Selectel, у каждого своя база и свой `.env.production` (не в git; копии хранят минимум два человека в менеджере паролей).

**Порядок работы:**
1. Создайте ветку от `staging` (`kebab-case`, то же имя, что у папки спеки).
2. Откройте PR **в `staging`**. CI запускает lint, typecheck, тесты, сборку и `pnpm audit`, а E2E-джоба проверяет сценарии покупки на приложении, собранном из PR (§12).
3. После merge GitHub Actions деплоит staging (`.github/workflows/deploy.yml`): `git reset --hard`, `pnpm install`, `prisma migrate deploy`, сборка в отдельную папку, подмена, `pm2 restart`. Затем короткий smoke-тест Playwright проверяет staging, ничего не меняя.
4. Production обновляется **вручную** — merge `staging` в `main`; тот же workflow деплоит prod.

Файлы, которые GitHub читает из ветки по умолчанию (`dependabot.yml`, workflow с `workflow_run`), начинают действовать только после попадания в `main`.

Ручной деплой, первая настройка сервера, nginx: [`DEPLOY.md`](../DEPLOY.md). Восстановление базы: [`dev/runbooks/restore-db.md`](../dev/runbooks/restore-db.md).

---

## 12. Тесты

**Unit и интеграционные — Vitest + Testing Library.** Файлы в `__tests__/`, папки повторяют исходники (`__tests__/lib/…`, `__tests__/api/…`). Запуск: `pnpm test:run`. Некоторые тесты специально читают конфиги и документы (workflow, `ecosystem.config.cjs`, `dependabot.yml`, документы по бэкапам) — при изменении этих файлов падающий тест ожидаем; обновляйте его осознанно, в том же PR.

**E2E — Playwright**, в `e2e/`: page objects в `e2e/pages/`, фикстуры в `e2e/fixtures/`, помощники в `e2e/support/`, Zod-схемы ответов API в `e2e/schemas/`, тесты в `e2e/tests/`. Спеки: [`dev/specs/e2e-coverage/spec.md`](../dev/specs/e2e-coverage/spec.md), [`dev/specs/e2e-p1/spec.md`](../dev/specs/e2e-p1/spec.md), [`dev/specs/e2e-p2/spec.md`](../dev/specs/e2e-p2/spec.md), [`dev/specs/e2e-p3/spec.md`](../dev/specs/e2e-p3/spec.md). Проекты:

| Проект | Папка | Что | Против чего |
|---|---|---|---|
| `smoke` | `e2e/tests/smoke/` | только чтение: все статичные публичные страницы (200, заголовок, без ошибок в браузере), ссылки шапки и подвала, баннер cookie, страница входа, перенаправление гостя с `/profile`, тестовая страница оплаты и webhook; без входа и без базы | локальное приложение, и staging после каждого деплоя |
| `api` | `e2e/tests/api/` | API checkout, заказов, check-email, кодов входа и заявок, с их лимитами (без браузера) | только локальное приложение |
| `purchase` | `e2e/tests/purchase/` | покупка билета, отклонённая оплата, распроданная прогулка, страница билета, профиль | только локальное приложение |
| `auth` | `e2e/tests/auth/` | экраны входа и регистрации, полный вход по коду, вход администратора по коду и паролю, перенаправления для гостей, пользователей и опасных `returnUrl` | только локальное приложение |
| `admin` | `e2e/tests/admin/` | просмотр основных страниц админки под ADMIN, только чтение | только локальное приложение |
| `admin-edit` | `e2e/tests/admin-edit/` | работа администратора (прогулки и их статусы, FAQ, команда, заказы и проблемы оплаты, заявки, блокировка пользователей, роли) и то, что сервер запрещает, с проверкой в админке, на публичном сайте (окно гостя) и в базе | только локальное приложение |
| `pages` | `e2e/tests/pages/` | страницы, которым нужны данные сида (прогулка, распроданная прогулка, экспедиция, BirdID), без ошибок в браузере | только локальное приложение |
| `mobile` | `e2e/tests/mobile/` | телефон 360 px (Galaxy S8): меню шапки, нет горизонтальной прокрутки, форма покупки и окно заявки помещаются на экран; ничего не отправляется | только локальное приложение |
| `forms` | `e2e/tests/forms/` | формы частных заявок и сертификата, лист ожидания экспедиции: проверка полей, сохранённая заявка, которую затем видит администратор, ошибка сервера, лимит обращений | только локальное приложение |

Всем проектам, кроме `smoke`, нужны данные из `e2e/seed.ts` (`pnpm e2e:seed`): три пользователя (`e2e-buyer@`, `e2e-other@`, `e2e-login@example.test`), два администратора (`e2e-admin@` и `e2e-admin-reset@example.test`, которому нужно сбросить пароль; тестовый пароль — в `seedData.ts`, сид хранит только его bcrypt-хеш), прогулка для покупки (2 типа билетов), распроданная прогулка, прогулка с одним местом для тестов отказа, два оплаченных заказа и экспедиция; фиксированные id — в `e2e/fixtures/seedData.ts`. Сид отказывается работать с любой базой не на `localhost` и перед записью удаляет свои данные. `e2e/tests/auth.setup.ts` входит за двух пользователей и администратора, записывая cookie сессии, подписанную `AUTH_SECRET`, поэтому у приложения и Playwright должно быть одно значение.

**Без ошибок в браузере.** Фикстура `health` (`e2e/support/pageHealth.ts`) отвечает на запросы к другим доменам локально и никуда их не отправляет, но только по точному списку: таблица стилей Google Fonts и два iframe подкаста. Всё остальное блокируется и считается проблемой. Раз сторонние ресурсы исключены, учитывается каждая ошибка в консоли и каждое необработанное исключение; сообщения не фильтруются. Страница, которая начала грузить что-то новое с другого домена, падает, пока его не добавят в список (и в CSP) осознанно. `e2e/support/publicPages.ts` перечисляет, какие страницы покрыты, а тест Vitest падает, если новая страница в `app/(site)` не попала ни в один список.

**Редактирование в админке (`admin-edit`).** Проект пишет данные, поэтому никогда не трогает строки сида, которые читают другие проекты (это проверяет тест Vitest по импортам). Всё, что он создаёт, называется `[E2E-P3] <метка> <тег>`; фикстура `p3` даёт каждой попытке теста свой тег и после теста, даже упавшего, удаляет строки этой попытки, а сброс сида удаляет все строки `[E2E-P3]`. У проекта свои строки в сиде (прогулка с проданным билетом, её гид, покупатель, заказ с проблемой оплаты, SUPERADMIN и пользователи для блокировки и смены роли); каждый файл спеки восстанавливает только свои строки сида в `beforeEach`, поэтому файлы могут идти параллельно. Тестовые сессии (сохранённые состояния в `auth.setup.ts` и те, что нужны самому тесту) создаёт `mintSessionCookie` (`e2e/support/sessionCookie.ts`). У server actions нет API, поэтому «существующая» прогулка вставляется через `pg` (`e2e/support/adminDb.ts`), а изменение делается в интерфейсе. Загрузка обложки проверяется с подменой `/api/admin/upload` в браузере: S3 в CI не настроен.

**Баннер cookie.** Выбор хранится в `localStorage['cookie-consent']`. Опция `cookieConsent` (`'accepted'` или `'unset'` по умолчанию) заранее принимает его; так делают только `pages` и `mobile`, потому что на телефоне баннер закрывает нижнюю часть экрана.

Два приёма позволяют честно тестировать вход без лазейки в приложении:
- **Подставленный код.** Письма в тестах не доставляются, поэтому после того как интерфейс запросил код, `plantLoginCode` (`e2e/support/db.ts`) заменяет сохранённый хеш на хеш известного кода (`E2E_LOGIN_CODE`, через `hashLoginCode` самого приложения), и тест вводит его. Всё дальше (CSRF-токен, вход, cookie, перенаправление) — код production. Помощник работает только с локальной базой, через `pg` (Playwright не может загрузить сгенерированный клиент Prisma).
- **Свой IP у каждого теста.** Лимиты считаются по IP (`X-Real-IP`, который в production всегда перезаписывает nginx) и по email, в памяти приложения на весь запуск. В проектах `api`, `auth` и `forms` каждый тест отправляет свой `X-Real-IP` (`isolateIp`, из `198.18.0.0/15`) и использует новые email (`uniqueEmail`) или email из сида, для которого код больше не запрашивает ни один тест. Правило: один запрос кода на email на тест. Оплата идёт в `YOOKASSA_MODE=stub` с `YOOKASSA_VERIFY_IP=false`; Playwright задаёт оба, а также `APP_URL`, приложению, которое запускает.

Локальный запуск (используйте отдельную базу, чтобы тестовые данные не смешивались с данными разработки; в Git Bash Prisma CLI нужен `DATABASE_URL` в окружении):

```bash
pnpm exec playwright install --with-deps chromium        # один раз
docker compose up -d
docker compose exec db psql -U postgres -c "CREATE DATABASE e2e"   # один раз
export DATABASE_URL=postgresql://postgres:devpassword@localhost:5432/e2e
export AUTH_SECRET=any-local-secret BASE_URL=http://localhost:3100
pnpm exec prisma migrate deploy
pnpm e2e:seed                 # заново перед каждым запуском: тесты занимают прогулку с одним местом и меняют число мест
NODE_ENV=production pnpm build
pnpm exec playwright test     # запускает pnpm start на порту из BASE_URL; все проекты
pnpm exec playwright test --project=purchase             # один проект
pnpm exec playwright show-report                         # HTML-отчёт последнего запуска
```

`BASE_URL` намеренно указывает на свободный порт: вне CI Playwright использует сервер, который уже отвечает на этом порту, а `pnpm dev` на :3000 работает с базой разработки. Против staging запускается только smoke: `BASE_URL=https://<staging> STAGING_USER=… STAGING_PASS=… pnpm exec playwright test --project=smoke`.

В CI:
- **`E2E (local app)`** в `.github/workflows/ci.yml` запускается на каждом PR в `staging` и `main` (в том числе от Dependabot) и вручную: контейнер Postgres, миграции, сид (дважды), `pnpm build`, затем проекты `smoke`, `api`, `purchase`, `auth`, `admin`, `forms`, `pages`, `mobile` и `admin-edit`; около 6 минут. Секреты репозитория не нужны (все значения — заглушки только для CI). Это **обязательная проверка** для `staging` и `main` (Settings → Rules / Branches → Require status checks). При падении HTML-отчёт загружается как артефакт запуска `e2e-report`.
- **`.github/workflows/playwright.yml`** запускает проект `smoke` против staging после каждого успешного деплоя staging и вручную. Секреты: `STAGING_URL`, `STAGING_USER`, `STAGING_PASS`. Это workflow с `workflow_run`, поэтому изменения в нём действуют только после попадания в `main`.
- Повторы: 1 в CI. Красный E2E разбирает автор PR.

**Нагрузочные — k6**, в `perf/`: прочитайте [`perf/README.md`](../perf/README.md) перед любым запуском (правила безопасности: никогда не production, тяжёлые прогоны только локально). `.github/workflows/perf.yml` запускает облегчённую версию на PR. Старый тест `/api/auth/check-email` запускается вручную: Actions → *k6 Load Test*.

---

## 13. Как мы работаем

Процесс описан в [`CLAUDE.md`](../CLAUDE.md). Кратко:
- **Сначала спека:** для нетривиальных фич — `dev/specs/<feature-name>/spec.md` с проверяемыми критериями успеха, утверждённая до написания кода.
- **TDD:** пишем падающие тесты, коммитим их (`test: …`), затем реализуем до зелёного. Тесты нельзя менять, чтобы они прошли.
- Каждому критерию успеха из спеки соответствует тест (§12); перед завершением запустите `pnpm test:run`.
- Сообщения коммитов: в повелительном наклонении, короче 72 символов. Никогда не коммитьте файлы `.env*`.
- Учёт фич: `dev/features/current-feature.md` и `features-history.md`.

---

## 14. Другие документы

| Документ | Содержание |
|---|---|
| [`README.md`](../README.md) | Краткий обзор, быстрый старт, команды, карта всех документов |
| [`CLAUDE.md`](../CLAUDE.md) | Процесс работы, стиль кода, правила архитектуры, особенности Next.js (его читают и AI-ассистенты) |
| [`DEPLOY.md`](../DEPLOY.md) | Устройство сервера, автоматический и ручной деплой, настройка нового сервера, nginx |
| [`dev/infrastructure.md`](../dev/infrastructure.md) | Сервисы, переменные окружения, cron-задачи, мониторинг, бэкапы, чек-лист запуска prod |
| [`dev/runbooks/restore-db.md`](../dev/runbooks/restore-db.md) | Восстановление базы из бэкапа |
| [`dev/features/`](../dev/features/) | Текущая фича и история завершённых |
| [`dev/specs/`](../dev/specs/) | Спеки фич |
| [`perf/README.md`](../perf/README.md) | Нагрузочные тесты: правила безопасности, запуск, чтение результатов |
| [`design.md`](../design.md), [`figma.md`](../figma.md) | Правила дизайн-системы; структура файла Figma и реестр компонентов |
| `/admin/help` | Инструкция для команды, на русском (в приложении, `lib/admin/manualContent.ts`): как устроен сайт, каждый раздел админки, работа с разработчиками, FAQ с вопросами покупателей |
| `AGENTS.md` | Генерируется `next dev` для AI-ассистентов — не редактировать |
