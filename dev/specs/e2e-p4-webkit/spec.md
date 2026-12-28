# Spec: e2e-p4-webkit (Safari / iPhone coverage in E2E)

**Goal:** The E2E suite runs the public pages, the phone checks, the iPhone purchase and the login code step in WebKit (Desktop Safari and an iPhone), in a separate parallel CI job, with the same strict page-health rule and no change to the app.

Builds on `dev/specs/e2e-p2/spec.md` (smoke, `mobile`, page health) and P0 to P3c. CLAUDE.md requires modern Chrome, Safari and Yandex Browser; today every project is Chromium.

## Findings from the code (these shape the design)

- **Projects reuse specs by `testMatch`.** A spec file may match several projects. The new projects run the existing specs; one new spec is added (OTP inputs).
- **`setup` runs in Chromium** (no `use`, so the default browser). A WebKit job still needs Chromium installed: `playwright install --with-deps chromium webkit`.
- **The cache key is `playwright-${hashFiles('pnpm-lock.yaml')}`.** If WebKit joined an existing key, a hit on a chromium-only cache would restore without WebKit and never save again. The WebKit job needs its own key.
- **The E2E job's concurrency group is `e2e-${{ github.ref }}` with `cancel-in-progress: true`.** A second job reusing it would cancel the first. `upload-artifact@v4` also refuses two artifacts with the same name in one run (`e2e-report`).
- **`__tests__/ci-workflows.test.ts` `job()` helper** finds a job by `\n  <name>:\n`, so `e2e-webkit` is found separately from `e2e`. The existing exact `--project` assertion stays valid if the main job's command is not touched.
- **Cookies:** `mintSessionCookie` sets `secure` and the `__Secure-` name only for `https:`. On `http://localhost` it writes a plain `authjs.session-token`, so WebKit's refusal of Secure cookies on http does not apply. `code-login.spec.ts` already asserts that the real login stores `authjs.session-token`; in WebKit that asserts the browser kept it. Staging is https, where Secure is fine. No change expected.
- **Dates:** `type="date"` and `datetime-local` exist only in admin forms (`BirdIdEditForm`, `DateRangeFilter`, `moscowTime.ts`), which stay on Desktop Chrome. The public site has none.
- **Viewport units:** the app uses `svh` and `dvh` (`Modal`, `CheckoutModal` `max-height: 92svh`; admin and ticket pages `100dvh`); no `100vh`. No `backdrop-filter`, no `structuredClone`, no app `scrollIntoView`. `:has()` appears in 4 hover-only rules (`BookPage`, `HomeBook`, `WalksTable`) and in `FragmentsGallery` (`html:has(.dialog[open])`, scroll lock of a native dialog on `/book`).
- **OTP step (`components/ui/otp/OtpInput.tsx`):** four boxes, `inputMode="numeric"`, `pattern="[0-9]*"`, `maxLength=4`, `autoComplete="one-time-code"` on box 1 only, `off` on the others. `useOtpInput.handleChange` spreads a multi-digit value from box N over the following boxes and submits when full. That is how iOS autofill delivers a code (all digits into the first box), so it is testable without a real phone.
- **`mobile/layout.spec.ts` compares against `window.innerWidth`.** iOS Safari can shrink-to-fit overflowing content (the layout viewport widens), which would make `scrollWidth <= innerWidth` hold even with a horizontal overflow. The reference must be the device width (`page.viewportSize().width`). In Chromium both are equal, so this only strengthens the test.
- **`mobile/header-menu.spec.ts` checks the scroll lock through `getComputedStyle(body).overflow`.** Older iOS Safari ignored `overflow: hidden` on `body` for touch scrolling, so the computed style proves nothing there. It also calls `page.setViewportSize(1280x800)`, which may not apply the desktop breakpoint in a mobile (`isMobile`) WebKit context.
- **`pageHealth`:** `watchPage` uses `context.route`, `route.fulfill`, `route.abort('blockedbyclient')`, `page.on('console'|'pageerror')`, and `requestAnimationFrame` in `settle`; all exist in WebKit. Differences to expect: console message text and `message.location().url` can differ or be empty (only the report text), and the cookie-consent init script runs in every frame, where `localStorage` may throw in an opaque-origin frame.

## Decisions

### 1. Devices
- **Phone: `devices['iPhone 13']`** (WebKit, about 390 px wide, touch, `isMobile`). 390 to 393 pt is the common current iPhone width, so it exercises the notch-era layout. The narrow worst case (360 px) is already covered by Galaxy S8; the value added here is the **engine**, not the width. iPhone SE (320 px) is narrower than the project's stated 360 px floor and would fail existing layout tests for non-engine reasons: out of scope (open question 1).
- **Desktop: `devices['Desktop Safari']`, yes, smoke only.** Desktop layout (the header nav, not the overlay) in WebKit is not exercised by the phone, and the cost is about 25 page loads. Nothing else runs there.
- Playwright WebKit is not iOS Safari: no real address bar, safe areas, software keyboard, or autofill UI. This is stated in the docs, not hidden.
- Both device names must exist in the installed `@playwright/test` (^1.66); a Vitest guard checks that.

### 2. Projects and what each runs
All local only (`webkit` is never run against staging in this spec). Reuse by `testMatch`; no spec is copied.

| Project | Device | Specs (testMatch) | Notes |
|---|---|---|---|
| `safari-desktop` | Desktop Safari | `smoke/public-pages`, `smoke/site-links`, `smoke/cookie-banner` | read-only; banner unset, like `smoke` |
| `iphone` | iPhone 13 | `smoke/public-pages`, `smoke/cookie-banner`, `mobile/*` | `cookieConsent: 'accepted'` (cookie-banner spec overrides to `unset`); depends on `setup`; no isolateIp (nothing submits) |
| `iphone-purchase` | iPhone 13 | `purchase/purchase.spec.ts` | `USER_STATE`, `isolateIp`, serial, 60 s timeout; `dependencies: ['setup', 'purchase']` so it never overlaps the desktop purchase tests on the shared seat count and checkout limit |
| `iphone-auth` | iPhone 13 | `auth/code-login.spec.ts`, `auth/otp-input.spec.ts` (new) | guest, `isolateIp` (code requests are rate limited per email and IP); depends on `setup` |

`smoke/site-links` is not run on the iPhone: it asserts the desktop nav, which is hidden at that width by design; `mobile/header-menu` covers the phone links. `api`, `admin`, `admin-edit`, `forms`, `pages`, `auth` (other files) stay Chromium only: no engine-specific risk found.

### 3. Page-health rule in WebKit
The rule stays strict: zero console errors, zero uncaught exceptions, zero off-allowlist third-party requests, no message filter. If WebKit reports something Chromium does not (a CSP `Refused to ...`, a font or iframe message), that is a **real finding for the owner**, not a reason to filter. Allowed adjustments, none of which weaken the rule: the failure text may omit an empty `location().url`; the cookie-consent init script may be wrapped in `try/catch` if `localStorage` throws in an opaque frame (a fixture fix, same stored value).

### 4. Test adjustments needed for WebKit (strengthening only)
- `mobile/layout.spec.ts`: compare `scrollWidth` and each element's `right` with `page.viewportSize().width`, not `window.innerWidth`.
- `mobile/header-menu.spec.ts`: besides the computed style, with the menu open a wheel scroll (`page.mouse.wheel`) leaves `window.scrollY` unchanged on a page tall enough to scroll; if the second test's `setViewportSize` does not give the desktop nav under `isMobile`, read the desktop links in a fresh non-mobile context (valid for Galaxy S8 too).

### 5. CI: a separate parallel job
- **New job `e2e-webkit`, `name: E2E (WebKit)`**, in `ci.yml`, with its own Postgres service, migrate, seed twice, build, and the same env as `e2e` (all CI-only dummies, no secrets, no path filters). Steps and env are duplicated, not shared, so the existing required `E2E (local app)` check is not touched.
- **Command:** `pnpm exec playwright test --project=safari-desktop --project=iphone --project=iphone-purchase --project=iphone-auth`.
- **Install:** `pnpm exec playwright install --with-deps chromium webkit` (Chromium for `setup`). **Cache key** `playwright-chromium-webkit-${{ hashFiles('pnpm-lock.yaml') }}` on `~/.cache/ms-playwright`. `--with-deps` runs apt every time, cache or not.
- **Concurrency group** `e2e-webkit-${{ github.ref }}`, `cancel-in-progress: true`. **Artifact name** `e2e-webkit-report`. `timeout-minutes: 25`.
- **Why separate:** the required check stays at about 5 minutes; a WebKit flake or outage cannot block money-flow merges; jobs run in parallel, so PR wall time becomes the slower of the two. **Estimate (to measure on the first run):** about 65 tests on one worker, install 1 to 2 minutes, build about 2 minutes, run 5 to 7 minutes: 10 to 12 minutes, parallel to the 5-minute job. Same-job would add 5 to 7 minutes to the required check.
- **Required check:** not at first. Keep the name stable and add no path filters so it can be promoted. Promote `E2E (WebKit)` to required in branch protection (owner, manual) after about 10 consecutive green PR runs with no retry-only passes. Until then a red WebKit job is a review signal, not a merge block.
- `playwright.yml` and the main `e2e` job: unchanged.

### 6. Staging smoke
**Not in this spec.** `playwright.yml` is read from `main` (`workflow_run`), so a change needs a companion PR into main, adds the WebKit install to a deploy gate, and the local job already covers the engine. WebKit on https staging would add real value later (Secure cookies, CSP, nginx headers in Safari). Follow-up once `E2E (WebKit)` has been stable: add a `smoke-webkit` project (`smoke/public-pages` only) and `--project=smoke-webkit` to `playwright.yml` through a companion PR with only that file (as in #187, #199).

## What to build
- `playwright.config.ts`: the four projects above.
- `e2e/tests/auth/otp-input.spec.ts` (new): the OTP attribute and autofill check; uses the existing `OtpStep` and `loginPage`.
- Edits to `e2e/tests/mobile/{layout,header-menu}.spec.ts` (Decision 4); `e2e/fixtures/index.ts` only if the `try/catch` in Decision 3 proves necessary.
- `.github/workflows/ci.yml`: job `e2e-webkit`.
- `__tests__/e2e/webkit-projects.test.ts` (new); `__tests__/ci-workflows.test.ts` (extended).
- `docs/developer-guide.en.md` and `.ru.md` (identical) §12: the four projects, what is not covered by Playwright WebKit, the job, the cache key, the promotion rule.

## Success criteria
`E` = Playwright spec under `e2e/tests/`; `V` = Vitest file under `__tests__/`.

- [ ] **SC1** (`V __tests__/e2e/webkit-projects.test.ts`): `devices['iPhone 13']` and `devices['Desktop Safari']` exist and are WebKit. The config has exactly `safari-desktop`, `iphone`, `iphone-purchase`, `iphone-auth` as new projects, each WebKit; `safari-desktop`'s `testMatch` matches only the three smoke files; no new project matches `api/`, `admin/`, `admin-edit/`, `forms/`, `pages/`; `iphone-purchase` depends on `setup` and `purchase` and is not `fullyParallel`; `iphone-purchase` and `iphone-auth` set `isolateIp`; `smoke` is still Desktop Chrome and the only project `playwright.yml` runs.
- [ ] **SC2** (`E smoke/public-pages`, `smoke/site-links`, `smoke/cookie-banner` via `safari-desktop`): all pass in Desktop Safari, including 200 and `h1` for the 14 pages, the two 308 redirects, the podcast iframe present and unreached, the cookie banner choices, and `health.problems()` empty on every page, with no filter added.
- [ ] **SC3** (`E smoke/public-pages`, `smoke/cookie-banner` via `iphone`): all pass on iPhone 13. In the banner spec «Принять» and «Отказаться» pass a trial click (not covered by anything) and store `accepted` and `rejected`.
- [ ] **SC4** (`E mobile/header-menu` via `iphone`, and `galaxy`'s existing `mobile`): the three menu tests pass on iPhone 13. With the menu open, a wheel scroll on a scrollable page leaves `scrollY` unchanged, and the body `overflow` is `hidden`; closed, both are lifted. The overlay and desktop link sets are equal.
- [ ] **SC5** (`E mobile/layout` via `iphone` and `mobile`): the 9 pages have `scrollWidth <= page.viewportSize().width` after the scroll to the bottom, with the widest element named on failure; the reference is the device width, not `innerWidth`.
- [ ] **SC6** (`E mobile/checkout`, `mobile/contact-modal` via `iphone`): the checkout form and the «Оплата билетов» dialog, and the contact dialog, are inside the viewport horizontally, every listed control passes `scrollIntoViewIfNeeded`, `toBeInViewport` and a trial click, and no request to `/api/checkout` or `/api/requests` is sent.
- [ ] **SC7** (`E purchase/purchase.spec.ts` via `iphone-purchase`): on iPhone 13, 2 adult and 1 child ticket reach the stub payment page, the stub pays, the return page shows success, `/api/orders/<id>` is `PAID`, the spots left drop by 3, and the profile card links to `/tickets/<uuid>`. Runs after, never together with, the `purchase` project.
- [ ] **SC8** (`E auth/code-login.spec.ts`, `auth/otp-input.spec.ts` via `iphone-auth`): the two existing code-login tests pass (wrong code, then right code, `authjs.session-token` stored). New: box 1 has `autocomplete="one-time-code"`, all four have `inputmode="numeric"` and `pattern="[0-9]*"`, boxes 2 to 4 have `autocomplete="off"`; filling the whole code into box 1 (as iOS autofill does) fills the four boxes and logs in.
- [ ] **SC9** (`V __tests__/ci-workflows.test.ts`): job `e2e-webkit` is named `E2E (WebKit)`; has its own `postgres:16-alpine` service, no `secrets.`, no path filters, and the same env keys and values as `e2e` (the existing `it.each` runs for both jobs); installs `playwright install --with-deps chromium webkit`; uses a cache key starting `playwright-chromium-webkit-` and different from the `e2e` job's; has concurrency group `e2e-webkit-${{ github.ref }}`; runs, in order after migrate, seed twice and `pnpm build`, exactly `--project=safari-desktop --project=iphone --project=iphone-purchase --project=iphone-auth`; uploads `e2e-webkit-report` on failure.
- [ ] **SC10** (`V __tests__/ci-workflows.test.ts`; docs; gate): the existing `e2e` job is unchanged (its exact eight-plus-one `--project` command, `chromium` only install, name `E2E (local app)`); `playwright.yml` still runs only `--project=smoke`. `docs/developer-guide.en.md` and `.ru.md` match and cover Decision 5. `pnpm test:run`, `pnpm lint`, `pnpm typecheck` pass; on a PR into `staging` both E2E jobs pass with `retries: 1`.

## Edge cases
- The cookie banner on a 390 px screen covers the lower part: `iphone` pre-accepts it; only the banner spec runs it unset.
- `iphone` and `purchase` both buy on `e2e-buy-walk`: capacity is 100,000, the assertion is relative (`spotsBefore - 3`), and the dependency order serialises them.
- `setViewportSize` to 1280x800 under `isMobile` may not change the breakpoint (see Decision 4).
- ru-RU money format: the tests use `\s` for the separator, which matches NBSP and narrow NBSP in both engines.
- `webkit` not installed locally: a clear Playwright "install" error, resolved by `pnpm exec playwright install webkit`; CI installs it.
- Retry: `retries: 1` on CI applies; a pass only on retry is a flake to look at, not a green.

## Error cases
- A WebKit-only failure that reveals an app bug: raise to the owner with the page, the message and the project. The test is not weakened, skipped or filtered; `test.fixme` with the reason only on the owner's decision.
- A page-health failure only in WebKit: the message is the finding.
- The seed is missing or the DB is not local: the same failures as the other projects.
- A required check misnamed or path-filtered: caught by SC9.

## Out of scope
- Real devices, BrowserStack, iOS software keyboard, real autofill or Safari's own scroll and address-bar behaviour; iPad; iPhone SE (320 px); iOS versions before the Playwright WebKit build.
- Admin pages, `api`, `forms`, `pages`, `admin-edit` in WebKit; Firefox; visual regression; a11y audits.
- Gallery interaction on `/book` (native dialog plus `:has()` scroll lock) and `:has()` hover captions on touch.
- WebKit in the post-deploy staging smoke (follow-up, Decision 6).
- Fixing any app bug found.

## Findings (not in scope; none was run)
1. `AuthFlow.tsx:468` uses `inputMode="text"`, `maxLength={6}` and `autoComplete="one-time-code"` for a code input, while the login code is 4 digits (`LOGIN_CODE_LENGTH`) with a numeric keypad in `OtpInput`. If this screen is reachable, iOS shows a text keyboard for a numeric code. Owner to confirm which screen uses it.
2. The scroll lock of the phone menu is only `body { overflow: hidden }` (class `no-scroll`); on older iOS Safari that does not stop touch scrolling. Playwright WebKit may not reproduce it: a real-device check is needed. The menu also has no `aria-expanded` or focus handling (known from e2e-p2).
3. `:has()`-based hover captions (`BookPage`, `HomeBook`) depend on hover; on touch they rely on tap-to-hover and are untested.
4. `/book` gallery locks scroll with `html:has(.dialog[open])` on a native `<dialog>`: untested in Safari.
5. No `100vh`, `backdrop-filter`, `structuredClone` or app `scrollIntoView` found: nothing to fix there. The existing `layout.spec` `innerWidth` reference is test-side, handled by SC5.

## Technical notes
**Files likely affected:** `playwright.config.ts`, `.github/workflows/ci.yml`, `e2e/tests/auth/otp-input.spec.ts`, `e2e/tests/mobile/{layout,header-menu}.spec.ts`, possibly `e2e/fixtures/index.ts`, `__tests__/e2e/webkit-projects.test.ts`, `__tests__/ci-workflows.test.ts`, `docs/developer-guide.{en,ru}.md`. Nothing under `app/`, `components/`, `lib/`.
**Constraints:** no app change; the existing required check unchanged; page-health rule unweakened; WebKit never reaches staging in this spec.
**Dependencies:** `@playwright/test` (WebKit build, devices `iPhone 13`, `Desktop Safari`), no new packages.

## Open questions
1. Should a 320 px check (iPhone SE) be added later, accepting that existing pages may overflow below the 360 px floor?
2. Confirm the promotion rule for `E2E (WebKit)` to a required check (about 10 consecutive green runs), or require it from the start.
3. Is the wheel-scroll assertion in SC4 acceptable if Playwright WebKit emulation proves unreliable for it? (Fallback: keep the computed-style check and record the real-device check in the docs.)
4. Staging WebKit smoke: confirm it stays a follow-up (Decision 6).
