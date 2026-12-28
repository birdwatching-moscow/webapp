# Spec: e2e-p2 (public pages, site navigation, mobile, cookie banner)

**Goal:** The E2E suite checks that every public page renders without browser errors, that every header and footer link works, that the site is usable on a phone, and that the cookie banner behaves as coded, without any change to the app and without a new network dependency.

Builds on `dev/specs/e2e-coverage/spec.md` (P0) and `dev/specs/e2e-p1/spec.md` (P1). It reuses the seed, the `setup` project, the fixtures and the CI job.

## Findings from the code (these shape the design)

**Public pages (`app/(site)`)**
- Public pages without login: `/`, `/walks`, `/walks/[slug]`, `/expeditions`, `/expeditions/[slug]`, `/about`, `/faq`, `/certificates`, `/birdid`, `/media`, `/partners`, `/oferta`, `/private`, `/private-parks`, `/private-lectures`, `/private-consultations`, `/book`. Not public or not pages: `/profile`, `/checkout/return`, `/dev/yookassa/[id]`, `(auth)/*`. `/private-walks` and `/private-events` are 308 redirects (`next.config.ts`) to `/private-parks` and `/private`.
- The `h1` of these pages does not depend on data: `/` «Помогаем природе через образование людей», `/walks` «Прогулки по Москве», `/expeditions` «Экспедиции», `/about` «О проекте», `/faq` «FAQ», `/certificates` «Подарочные сертификаты», `/media` «СМИ и материалы о бердвотчинге», `/partners` «Друзья и партнёры проекта», `/oferta` «Политика в отношении обработки персональных данных», `/private` «Частные события», `/private-parks` «Парки Москвы и окрестностей», `/private-lectures` «Лекции», `/private-consultations` «Персональные консультации», `/book` «Книга «В том дереве слева»». So empty lists never remove the heading, and **no seed rows are needed for these**. FAQ, team and walk lists have empty states.
- **`/birdid` has no `h1` unless the `BirdId` singleton row exists** (`BirdIdHeroInfo` renders it from `birdId.title`; the row is created only by the admin form). The seed has no such row. So `/birdid` is local-only and needs one seeded row.
- `/oferta` renders its `h1` twice (a mobile and a desktop header, one hidden by CSS). Locators must use visible headings (`getByRole('heading', { level: 1 })` ignores hidden ones).
- Detail pages need seeded data: `/walks/e2e-buy-walk`, `/walks/e2e-sold-out-walk`, `/expeditions/e2e-expedition` already exist in the seed. Staging may have none, so these stay local.

**Third-party loads** (CSP in `middleware.ts`, `app/globals.css`, `components/HomePodcast`)
- The browser itself requests only: the Google Fonts stylesheet (`@import` in `globals.css`; font files come only through that stylesheet), and on `/` one iframe, Yandex Music or Apple Podcasts (`PodcastPlayer`, chosen by the browser time zone, `loading="lazy"`). Remote images (`storage.yandexcloud.net`) go through the app's own `/_next/image`, so they are same-origin for the browser. Links to VK, Telegram, Wikimedia and so on are only `<a href>`.
- The CSP also allows `flagcdn.com`, `upload.wikimedia.org`, `unpkg.com` for images; no page in scope requests them today.
- A CI runner or a firewall can fail these requests and a failed request logs a console error, so a blanket "no console errors" would be flaky, and a blanket ignore would hide real errors.

**Cookie banner (`components/CookieConsent`)**
- Rendered once by `app/(site)/layout.tsx`. State is `localStorage['cookie-consent']`, value `'accepted'` or `'rejected'`; no cookie, no server call. It shows after hydration (an effect) when the key is missing. Buttons «Принять» and «Отказаться»; both hide it. A link «Политике конфиденциальности» goes to `/oferta`.
- It is `position: fixed` at the bottom, `z-index` of the header, with `pointer-events: auto` on the banner, so on a phone it can cover the lower part of the screen (the buttons are stacked). Existing desktop projects are green with it showing, so they stay as they are.
- Nothing else reads the key (only that file mentions it): the choice has no effect (see Findings).

**Header and footer (`components/Header.tsx`, `Footer.tsx`)**
- Header links: logo `/`, «Прогулки», «Экспедиции», «Частные», «Книга», «О проекте», and for a guest «Войти» (`/login`). The desktop nav and the mobile overlay hold the same links. The hamburger («Открыть меню») renders the overlay conditionally; the overlay has a close button («Закрыть меню»), closes on Escape, on a link click and on navigation. The menu sets `no-scroll` on `body`. There is **no `aria-expanded`, no dialog role and no focus management**.
- Footer: 3 + 5 internal links (`/walks`, `/expeditions`, `/private`, `/about`, `/faq`, `/book`, `/certificates`, `/birdid`), «Оферта» (`/oferta`), `mailto:birdwatching@mail.ru`, and two external links (`vk.ru`, `t.me`) with `target="_blank"` and `rel="noopener noreferrer"`.
- `/media` and `/partners` are not linked from the header or footer.

**Mobile**
- The walk page's checkout form opens the `CheckoutModal` on submit with no request. A request goes out only on «Оплатить». The contact modal sends nothing until «Отправить». So the mobile tests never submit, never touch a rate limit and need no `isolateIp`.

## Decisions

### 1. Third parties: stub by an exact allowlist, then require zero errors
A fixture, `health`, is used by every page-rendering test in the new specs. It does two things:
- **Stubs every request whose origin is not `BASE_URL`'s** (`context.route`), answered locally and never sent: only an allowlist of (host, resource type) pairs is permitted: `fonts.googleapis.com` as `stylesheet` (answered with an empty CSS file, so no font requests follow), `music.yandex.ru` and `embed.podcasts.apple.com` as `document` (an iframe; answered with a tiny empty HTML page). Anything else (another host, or the same host with another resource type) is aborted **and recorded as a problem**.
- **Records every `console` message of type `error` and every `pageerror`** (uncaught exception), with no filter at all.
A test passes only if both lists are empty after the page loads and the test has scrolled to the bottom (to trigger lazy iframes and images).

Why this and not the alternatives:
- Blanket-ignoring errors hides real ones; ignoring by message text is brittle (Chrome's text for a failed load is generic and carries no reason). Stubbing removes the cause instead of the symptom, so the zero-error rule can stay strict.
- Aborting instead of stubbing makes Chrome log "Failed to load resource", which is exactly the noise to avoid.
- Not touching third parties also keeps the staging smoke hermetic: a Yandex or Google outage can't fail the deploy check.
- Same-origin failures (a 404 JS chunk, `/_next/image` failing because Yandex storage is down) are real failures and are **not** allowlisted. If staging proves flaky because of `/_next/image`, that is a decision for the owner, not a silent filter.
- The allowlist is the CSP's own list narrowed to what the pages really load; a new third-party dependency makes a test fail with the URL, which is the intent: someone must add it on purpose (and to the CSP).
- The policy (`isAllowedThirdParty(url, resourceType)`, the stub per type) is a pure function in `e2e/support/pageHealth.ts` and unit-tested. It imports no DB or seed, so smoke specs may use it.

### 2. Projects and where each check runs
| Project | Specs | Runs on | Notes |
|---|---|---|---|
| `smoke` (extended) | `smoke/public-pages`, `smoke/site-links`, `smoke/cookie-banner` | local, and staging after each deploy | read-only GETs and browser-only `localStorage`; no data, no login |
| `pages` (new) | `pages/detail-pages` | local only | needs seeded walks, expedition, `BirdId` row; Desktop Chrome, banner pre-accepted |
| `mobile` (new) | `mobile/*` | local only | device below; depends on `setup` (a logged-in buyer for the checkout test) |

- **Why staging gets the static pages, links and banner:** these catch the failures that matter after a deploy (a page that 500s, a broken link, a console error from a bad bundle) and need nothing but the URL. `playwright.yml` is not changed (`--project=smoke`); the smoke project simply gets three more specs. Adds about 1 minute to that workflow.
- **Mobile locally only for now:** its valuable checks (checkout form, contact modal) need seeded data, and the rest need no data but would need a second staging project in `playwright.yml`, which only takes effect once merged to `main` (a `workflow_run` workflow). Open question 1.
- **Mobile device: `devices['Galaxy S8']`** (360x740, touch, Chromium). Why: 360 px is the narrowest common Android width, stricter than a 412 px Pixel 7, and layout breaks show up at the narrow end first; it stays Chromium, like Chrome for Android and Yandex Browser, so no new browser is installed (WebKit is out of scope). The name must exist in the installed Playwright; if not, use `devices['Pixel 7']` with `viewport: { width: 360, height: 800 }`.

### 3. Cookie banner and the other projects
- New option fixture `cookieConsent: 'accepted' | 'unset'`, default `'unset'` (real behaviour). `'accepted'` adds an init script that sets `localStorage['cookie-consent'] = 'accepted'` before any page script runs. It is set on `pages` and `mobile` (a stacked, full-width banner would cover the lower screen of a phone, and it is not what those tests are about).
- **`smoke`, `api`, `purchase`, `auth`, `admin`, `forms` are not changed.** They are green with the banner showing on desktop; pre-accepting would hide a real overlap bug and churn working tests. If a P1 or P2 test later flakes because the banner covers a control, that test (or project) opts in with `cookieConsent: 'accepted'`. Only the banner spec sets `'unset'` explicitly.
- The banner spec asserts storage as the code does: `localStorage['cookie-consent']`, read with `page.evaluate`.

### 4. Seed
One change: a `BirdId` singleton row (`id: 'singleton'`, `title: '[E2E] BirdID'`, `registrationOpen: false`, no ticket types, no team), created by `e2e/seed.ts` and deleted in its reset (children before parents). Constants in `seedData.ts`: `E2E_BIRDID = { id: 'singleton', title: '[E2E] BirdID' }`. No FAQ, media, partner or team rows are added: the pages' headings are static and the tests do not assert list content. (Media and partners lists come from code constants, not the DB.)

### 5. Locators and `data-testid`
Roles and visible text. The site header is `getByRole('banner')`, the footer `getByRole('contentinfo')`; the menu buttons by their accessible names «Открыть меню» / «Закрыть меню»; the banner by its buttons «Принять» / «Отказаться». Existing test ids already in the app, reused as they are: `ticket-row`, `ticket-total`. **No new `data-testid` is added. No file under `app/`, `components/` or `lib/` changes, and no test touches app code.** (Verify `banner` and `contentinfo` resolve to the layout's header and footer in the red phase; the other `<header>` elements sit inside `<main>`.)

### 6. CI
- New command, exactly: `pnpm exec playwright test --project=smoke --project=api --project=purchase --project=auth --project=admin --project=forms --project=pages --project=mobile`, after the seed (twice) and build steps. `__tests__/ci-workflows.test.ts` asserts that string.
- Time: about 5 minutes today. Estimate +2 to 3 minutes (about 25 page loads and 15 mobile tests on one worker, third parties stubbed so no network waits), so 7 to 8 minutes, far below `timeout-minutes: 25`. No new env or secrets. `playwright.yml` unchanged.
- Parallel safe: all new specs are read-only (no writes, no rate-limited endpoint is hit).

## What to build

- `e2e/support/publicPages.ts` (pure data): `STATIC_PUBLIC_PAGES` (path + h1 text, 14 entries), `LEGACY_REDIRECTS` (`/private-walks` to `/private-parks`, `/private-events` to `/private`), `NON_PUBLIC_ROUTES` (the excluded routes with a reason).
- `e2e/support/pageHealth.ts`: `isAllowedThirdParty`, `stubResponseFor`, `watchPage(page)` (installs the route and the listeners, returns `problems()`); `health` fixture and `cookieConsent` option in `e2e/fixtures/index.ts`.
- Page objects: `SiteHeader` (desktop links, menu button, close button, overlay links), `SiteFooter` (internal and external links), `CookieBanner` (buttons, `stored()` reading localStorage).
- Specs as in the criteria; `playwright.config.ts` gets `pages`, `mobile`, and the `cookieConsent` option type; `e2e/seed.ts` and `seedData.ts` as in Decision 4.

## Success criteria
`E` = Playwright spec under `e2e/tests/`; `V` = Vitest file under `__tests__/`.

**Public pages**
- [ ] **SC1** (`E smoke/public-pages.spec.ts`): for each of the 14 pages in `STATIC_PUBLIC_PAGES`, `goto` answers 200 and exactly one visible `h1` has the listed text. `/private-walks` and `/private-events` answer 308 (no redirect followed) with `Location` path `/private-parks` and `/private`, and the final pages answer 200.
- [ ] **SC2** (`E smoke/public-pages.spec.ts`): on each of those pages, after the `h1` is visible and the page is scrolled to the bottom, `health.problems()` is empty: no console `error`, no `pageerror`, no third-party request outside the allowlist. On `/`, the podcast iframe is present (its request was stubbed, not sent).
- [ ] **SC3** (`E pages/detail-pages.spec.ts`; seeded data): `/walks/e2e-buy-walk` answers 200 with the `h1` «[E2E] Buy walk», a section «Оплата» and the button «Купить»; `/walks/e2e-sold-out-walk` shows «Билеты закончились» and no «Купить» button; `/expeditions/e2e-expedition` answers 200 with the `h1` «[E2E] Expedition»; `/birdid` answers 200 with the `h1` «[E2E] BirdID». Each has empty `health.problems()`. From `/walks` the card link for «[E2E] Buy walk» leads to its page, and likewise for the expedition.

**Header and footer**
- [ ] **SC4** (`E smoke/site-links.spec.ts`, desktop, guest, on `/`): the header holds the links «Прогулки», «Экспедиции», «Частные», «Книга», «О проекте», «Войти» and the logo link `/`; the footer holds the 8 internal links, «Оферта» and the contacts. Every internal `href` (collected from the DOM, de-duplicated, path-only) answers 200 through `request.get` (redirects followed, final status 200), none 404; the collected set contains all of the expected links above. The mailto link matches `^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$`; each external link parses as an `https` URL with `target="_blank"` and `rel` containing `noopener`; no external or mailto URL is requested by the test (no `request` or navigation to them).

**Mobile (`mobile` project, 360 px)**
- [ ] **SC5** (`E mobile/header-menu.spec.ts`): on `/`, the desktop nav links are not visible and «Открыть меню» is. Clicking it shows the overlay: the links «Прогулки», «Экспедиции», «Частные», «Книга», «О проекте», «Войти» and the button «Закрыть меню» are visible and the page behind does not scroll (`body` computed `overflow` is `hidden`). «Закрыть меню» closes it; opening again and pressing Escape closes it; opening with the keyboard (focus the button, Enter) works. Closed, the overlay links are gone and the body scrolls again.
- [ ] **SC6** (`E mobile/header-menu.spec.ts`): the overlay's internal `href` set equals the desktop header's set (read from the DOM at 360 px and at a desktop viewport), and clicking «Экспедиции» in the overlay lands on `/expeditions` with the `h1` visible and the overlay closed.
- [ ] **SC7** (`E mobile/layout.spec.ts`): on `/`, `/walks`, `/walks/e2e-buy-walk`, `/expeditions/e2e-expedition`, `/private-parks`, `/faq`, `/about`, `/oferta`, `/login`, after load and a scroll to the bottom, `document.documentElement.scrollWidth <= window.innerWidth`. On failure the message names the widest overflowing element.
- [ ] **SC8** (`E mobile/checkout.spec.ts`; logged-in buyer): on `/walks/e2e-buy-walk` the ticket rows, the quantity control and «Купить» are inside the viewport horizontally. Choosing 1 adult ticket updates `ticket-total`. «Купить» opens the dialog «Оплата билетов»; the dialog is within the viewport (left >= 0, right <= viewport width) and its total, «Оплатить» and «Закрыть» are reachable (scrolled into view inside the dialog, not covered). The close button closes it. No request to `/api/checkout` is made in the whole test.
- [ ] **SC9** (`E mobile/contact-modal.spec.ts`): on `/private-consultations`, «Оставить заявку» opens the dialog; it is within the viewport horizontally, the name, email and message fields, the consent checkbox and «Отправить» can each be scrolled into view and are not covered; closing it leaves the page usable. No request to `/api/requests` is made; nothing is submitted.

**Cookie banner**
- [ ] **SC10** (`E smoke/cookie-banner.spec.ts`; `cookieConsent: 'unset'`): on a first visit to `/` the banner text and the buttons «Принять» and «Отказаться» are visible, and `localStorage['cookie-consent']` is `null`. «Принять» hides it and stores `'accepted'`; after a reload, and on another page, it stays hidden.
- [ ] **SC11** (`E smoke/cookie-banner.spec.ts`): «Отказаться» hides it and stores `'rejected'`; it stays hidden after a reload. With `'accepted'` or `'rejected'` set before load, it never appears. After the key is removed, it appears again. The link «Политике конфиденциальности» has `href` `/oferta`, and `/oferta` answers 200.

**Guards and infrastructure**
- [ ] **SC12** (`V __tests__/e2e/pageHealth.test.ts`, `V __tests__/e2e/publicPages.test.ts`): `isAllowedThirdParty` allows exactly the three (host, type) pairs and rejects the same host with another type, a CSP host (`flagcdn.com`) and an unknown host; same-origin is never "third party". `stubResponseFor` returns an empty `text/css` for a stylesheet and an HTML body for a document. The route guard: every `page.tsx` under `app/(site)` (excluding `(auth)`) is in `STATIC_PUBLIC_PAGES`, is a known dynamic page (`walks/[slug]`, `expeditions/[slug]`, `birdid`), or is in `NON_PUBLIC_ROUTES`, so a new public page cannot be forgotten.
- [ ] **SC13** (`V __tests__/e2e/seed.test.ts`, `V __tests__/e2e/seedData.test.ts`, updated): the seed creates the `BirdId` singleton with `E2E_BIRDID`'s title and deletes it in the reset before creating; a second run makes the same calls; a non-local `DATABASE_URL` still fails before any DB call.
- [ ] **SC14** (`V __tests__/ci-workflows.test.ts`, `V __tests__/e2e/smoke-isolation.test.ts`; docs; gate): the E2E job's command is exactly the eight `--project` flags in Decision 6, after the seed and build steps; `playwright.yml` still runs only `--project=smoke`. The three new smoke specs import no `support/db`, `support/authStates`, `fixtures/seedData` or `support/stubPayment`. `docs/developer-guide.en.md` and `.ru.md` (identical) §12 gain the two projects, the three smoke specs, the third-party and cookie rules and the new CI time. `pnpm test:run`, `pnpm lint`, `pnpm typecheck` pass. On a PR into `staging` the job passes with `retries: 1` in under 25 minutes.

## Edge cases
- Banner hidden at first paint, shown after hydration: tests wait for it with a web-first assertion, never a fixed sleep.
- Lazy iframe or image: the scroll to the bottom happens before the check; no `networkidle`.
- `/oferta` has two `h1` in the DOM; only the visible one counts.
- A walk or expedition on staging with real names: not used by the staging specs.
- Legacy redirects are asserted at the redirect itself (no follow), then the final page.
- The overlay opens only on the page it was opened on, so each mobile test starts on a fresh page.
- Header links for a logged-in user differ («Личный кабинет», «Админка»); SC4 and SC5 run as a guest.

## Error cases
- A page returns non-200, or its `h1` is missing: that page's test fails with its path.
- A console error, uncaught exception or a request outside the allowlist: the test fails and lists each message or URL. This includes errors that exist today (see Findings): they are not skipped or filtered.
- A broken internal link: the failure names the link text and `href`, and the status.
- The `mobile` or `pages` project run without the seed: the failure names the missing seeded row, not a bare locator timeout.

## Out of scope
- Visual regression, Firefox, WebKit, a11y audits (separate agent), performance.
- Fixing app bugs. Assertions of missing a11y features (`aria-expanded`, focus management): see Findings.
- Fetching external links (VK, Telegram, Wikimedia, mail); testing the podcast players themselves.
- A mobile project on staging (open question 1); pre-accepting cookies in the old projects.
- Admin and authenticated pages (done in P1); `/checkout/return`, `/dev/yookassa/*`, password-reset pages.
- Seed rows for FAQ, team, media or partners; asserting list content of any page.

## Findings (not in scope)
No test asserts buggy behaviour. None of these was run; the console-error status of each page is unknown until the red phase.
1. **If a page logs a console error today**, its SC2 or SC3 test fails. It is not allowlisted. Proposal: the owner decides per error, to fix the app first, or to mark that single test `test.fixme` with the error in the reason (never a message filter).
2. **`/birdid` has no `h1`** when the `BirdId` row is missing (a fresh DB, or maybe staging). The page has no empty-state heading.
3. **No accessibility semantics on the mobile menu:** no `aria-expanded` on the hamburger, no dialog role, focus does not move into the overlay or return to the button. The requested focus and `aria-expanded` checks are therefore not written; SC5 checks only what exists (button, Escape, keyboard open, no scroll). For the a11y agent.
4. **The cookie choice has no effect:** `'rejected'` and `'accepted'` are stored but nothing reads them, while the text promises "метрические данные и аналитика". SC10 and SC11 assert only what the code does (storage and visibility).
5. **`/oferta` is a template:** «ООО «Название компании»», `<ИНН>`, `<ОГРН>`, `<Адрес>` are unfilled placeholders on a public legal page.
6. **`/media` subtitle looks cut off:** «Здесь материалы для».
7. **`/media` and `/partners` are not reachable from the header or footer** (only from sections on the home page).
8. **Google Fonts are loaded by CSS `@import` at runtime from `fonts.googleapis.com`:** the stub hides a possible outage or block for Russian visitors. Not tested (out of scope, performance and availability).
9. **Duplicated `h1` in the DOM on `/oferta`** (one hidden by CSS); harmless for assistive tech, noted for the locator rule above.
10. Already known and unchanged: checkout 500 for an unknown `walkId`; no walk status/date check in checkout; every stub purchase logs "checkout widget failed" (SC8 never pays, so it is not hit).

## Technical notes
**Files likely affected:** `playwright.config.ts`, `.github/workflows/ci.yml`, `e2e/seed.ts`, `e2e/fixtures/{seedData,index}.ts`, `e2e/support/{publicPages,pageHealth}.ts`, `e2e/pages/{SiteHeader,SiteFooter,CookieBanner}.ts`, `e2e/tests/smoke/{public-pages,site-links,cookie-banner}.spec.ts`, `e2e/tests/pages/detail-pages.spec.ts`, `e2e/tests/mobile/{header-menu,layout,checkout,contact-modal}.spec.ts`, `__tests__/e2e/{pageHealth,publicPages,seed,seedData,smoke-isolation}.test.ts`, `__tests__/ci-workflows.test.ts`, `docs/developer-guide.{en,ru}.md`. Nothing under `app/`, `components/`, `lib/`.
**Constraints:** no app change; smoke stays free of DB, auth states and seed data; third parties never reached; the new specs write nothing and hit no rate-limited endpoint; mobile-first rules are tested, not changed.
**Dependencies:** `@playwright/test` (device list: `Galaxy S8`), no new packages.

## Decisions (owner, 2026-12-15)
1. `mobile` runs locally only.
2. The zero-console-error rule is strict on staging too: a failure is the signal.
3. The existing projects do not pre-accept the cookie banner; only `pages` and `mobile` do.
4. The phone is Galaxy S8 (360 px).
