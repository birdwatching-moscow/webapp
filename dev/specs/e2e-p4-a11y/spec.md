# Spec: e2e-p4-a11y (automated axe scans, keyboard and focus checks)

**Goal:** The E2E suite fails a PR when a scanned page or dialog gains a WCAG 2.1 A/AA violation, and checks the keyboard and focus behaviour of the header, phone menu, dialogs, quantity dropdown and code boxes that axe cannot see, with the violations that exist today either fixed or listed in a reviewed baseline that can only shrink.

Builds on P0 to P3c. It reuses the seed, `setup`, the fixtures, `cookieConsent`, `isolateIp`, `e2e/support/publicPages.ts`, the page objects and the `E2E (local app)` job.

## Findings from the code (these shape the design)

- **`@axe-core/playwright` is not installed** (`package.json` has only `@playwright/test`). `axe-core@4.14.1` is in `pnpm-lock.yaml` as someone else's dependency, so it is not importable directly under pnpm; the new package brings its own copy.
- **No skip link exists.** The site layout (`app/(site)/layout.tsx`) is Header, children, Footer, CookieConsent; the first Tab stop is the logo.
- **Phone menu (`components/Header.tsx`):** no `aria-expanded`/`aria-controls` on the hamburger, no dialog role on the overlay, no focus move into it, no focus trap, no focus return. Escape closes it (works).
- **`hooks/useFocusTrap.ts` is unused anywhere.** It already does "focus first control, trap Tab, restore focus to the previous element on cleanup", which is exactly what the menu and the dialogs lack.
- **Dialogs:** `components/ui/modal/Modal.tsx` (contact, confirm dialogs) and `components/purchase/CheckoutModal.tsx` both have `role="dialog"`, `aria-modal`, a label, focus-first-control on open, a Tab trap and Escape. **Neither restores focus to the trigger on close** (focus falls to `body`). CheckoutModal ignores Escape while a payment is being checked (not tested here: needs a payment).
- **Quantity control (`components/ui/dropdown/Dropdown.tsx`):** a `button[aria-haspopup=listbox][aria-expanded]` plus `ul[role=listbox]` of `li[role=option]`. Escape closes and refocuses the trigger (works). **Options are not focusable and there are no ArrowUp/ArrowDown/Enter handlers**, so a keyboard user can open the list but cannot choose a quantity (WCAG 2.1.1; it blocks buying a ticket). The trigger id is `dropdown-trigger-${value}`, so two dropdowns with the same value on one page get a duplicate id (axe `duplicate-id-*` may report it).
- **Code boxes (`hooks/useOtpInput.ts`):** typing a digit moves to the next box; Backspace on an empty box moves to the previous one (on a filled box it only clears it); ArrowLeft/ArrowRight move; paste strips non-digits, fills from box 0 and focuses box `min(length, 3)`; a full code submits at once.
- **Focus styles:** there is no global outline rule. `:focus-visible` is styled per component; `outline: none` appears in 13 CSS files (`Input`, `Button`, `OtpInput`, `Modal`, `CheckoutModal`, `ContactForm`, `ImageUpload`, admin modules), so each one must have a replacement indicator.
- **Reduced motion:** there is no `motion`/framer import. `prefers-reduced-motion` is handled in 3 CSS files (`FragmentsGallery`, `skeleton`, `PasswordVisibilityButton`); `Spinner` and the hamburger have none. Not tested (see Out of scope).
- **Known gaps from earlier specs** (P2 Findings 3, 9; P3 Finding 1; P3c Finding 10): the menu above; walk and expedition admin form labels are not associated with their inputs (several repeat on one page); `/oferta` renders its `h1` twice (one hidden by CSS, which axe ignores).
- **Cannot be known without running axe:** the actual violation list. Candidates from reading the code: `label` and `label-title-only` in admin forms, `duplicate-id-*`, `aria-allowed-attr`/`aria-required-children` on the custom listbox, `color-contrast` (grey text, the banner), `link-name` (logo link wraps `<Logo />`), `nested-interactive`, `heading-order`.
- `.claude/agents/a11y.md` sets WCAG 2.1 AA as the target and names `useFocusTrap`, focus return to the trigger, and 3:1 focus indicators: this spec follows it.

## Decisions

### 1. Rule set and reporting
- `new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])`. **No `best-practice` tag** in the gate: it brings page-level opinions (`region`, `landmark-one-main`, `page-has-heading-one`) that fail on the template pages and are not WCAG failures; a separate report-only run can follow (Open question 4). `color-contrast` is part of `wcag2aa`, so contrast is covered here. **No `disableRules`, no `exclude` of whole regions**; the only way to accept a violation is a baseline entry (Decision 2).
- Scans run with `page.emulateMedia({ reducedMotion: 'reduce' })` (so a fading element is not measured mid-transition) after the page's `h1` or dialog is visible, and after a scroll to the bottom for lazy content. No sleeps.
- **One assertion per scan:** `await expectNoA11yViolations(page, scanKey, options?)` in `e2e/support/a11y.ts`. It runs axe, drops baselined results, and asserts `expect(report, title).toBe('')` where `report` has one line per remaining violation: `rule-id [impact] target (html snippet start) - help url`, sorted by impact. It also **fails on a stale baseline entry** (one for this scan that no longer matches anything) with the line `STALE BASELINE: rule target - remove it`. The full axe result (violations and `incomplete`) is attached to the Playwright report as JSON for triage; `incomplete` never fails.
- A result with impact `critical` can never be baselined (the helper refuses and reports it as a violation).

### 2. Violation policy (recommended: baseline, with fix-first for small bugs)
| Option | For | Against |
|---|---|---|
| A. Fix everything before merge | Cleanest end state, no list | Unknown size; contrast and admin-form labels may need design or many-file changes; blocks the PR and mixes a test PR with a UI rework |
| B. `test.fixme` per page | Simple | Switches off the whole page: a new violation on it goes unseen. Not acceptable |
| **C. Baseline (recommended)** | The suite is green and strict from day one: any new violation, or any new page, fails. Debt is explicit and reviewable | Needs the guard below and discipline |

**Recommendation: C, together with your usual pattern.** In the red phase every real result is triaged into one of three outcomes, and **the owner approves each row before anything is fixed or baselined**:
1. **Fix now** (test first, same PR, after asking): a small, mechanical change in one or two files that changes no design (a missing `aria-*`, an `htmlFor`/`id` pair, a `title`, a duplicate id). The scan is the failing test.
2. **Baseline**: needs a design or copy decision (colour palette), or touches many files or an admin form (label association across the walk/expedition forms), or is a larger feature. One entry per (scan, rule, target).
3. **Finding**: an issue axe cannot see, listed in this spec's Findings with a follow-up spec name.

Baseline mechanics (`e2e/support/a11yBaseline.ts`, pure data):
- `A11Y_BASELINE: { scan: string; rule: string; target: string; reason: string; tracking: string }[]`. `target` is axe's exact selector; no wildcards, no regexes, no "all pages", no rule-wide entry.
- Guard `__tests__/e2e/a11yBaseline.test.ts` (Vitest): every entry has a non-empty `reason` and `tracking` (a spec name or issue number); `scan` is a key of the scan registry; `rule` matches `^[a-z0-9-]+$`; `target` is non-empty and has no `*`; no duplicate (scan, rule, target); and `A11Y_BASELINE.length <= A11Y_BASELINE_CEILING`, a number written in the test file. At the end of the red phase the ceiling is set to the approved count; raising it later means editing a test file in a PR, which is a visible diff, and the baseline test is a required check. Together with the stale-entry failure, entries can only be removed or fixed, never silently added.
- If the red phase finds that a rule fails on dozens of unique targets (a form with 40 unlabeled inputs), list them all: the length is the honest size of the debt, and the ceiling reflects it. Do not collapse them.

### 3. Projects, CI, time
- **One new project `a11y`**, appended last to the existing E2E command: `pnpm exec playwright test --project=smoke --project=api --project=purchase --project=auth --project=admin --project=forms --project=pages --project=mobile --project=admin-edit --project=a11y`. `__tests__/ci-workflows.test.ts` asserts that exact string. Config: Desktop Chrome, `cookieConsent: 'accepted'` (specs that need the banner set `'unset'` themselves), `isolateIp: IS_LOCAL`, `dependencies: ['setup']`, `fullyParallel: true` (read-only). Describes that need a phone use `test.use({ ...devices['Galaxy S8'] })`. Local only (not in `playwright.yml`): it needs seeded data and logins.
- **Same job, not a separate one.** A separate job would be a new check name: branch protection on `staging` and `main` would need editing by the owner, and it would repeat the 4 to 5 minutes of install, seed and build. The `a11y` project starts after everything else, so a failure is attributed by project name in the report.
- **Time:** about 45 axe scans (1.5 to 3 s each on one worker) and about 15 keyboard tests: estimate **+3 to 4 minutes** on top of the current run, far below `timeout-minutes: 25`. Measured on the first PR; if the job exceeds 15 minutes, the owner decides between sharding and moving the page scans to a job of their own.
- No new env, secret or seed row. `playwright.yml` is not changed.

### 4. Fix or finding for the known keyboard failures
The target behaviour is asserted (the tests are the spec for the fix), the red phase confirms each fails today, and the owner picks per item:
- **Phone menu** (SC9) and **focus return in dialogs** (SC10): fix in this PR using the existing `useFocusTrap`. Small, one file each, and they are the gaps you already named.
- **Keyboard selection in the quantity dropdown** (SC11): a behaviour change in a shared component (arrow keys, Enter, `aria-activedescendant` or focusable options), though still one file. It blocks purchase for keyboard users, so the default proposal is to fix it here; if the owner prefers a separate spec, that single test is marked `test.fixme('<tracking>')`. A Vitest guard fails if any `fixme` in `e2e/tests/a11y/` has no tracking text or if their count exceeds the approved number (0 by default).
- **Skip link:** none exists, so nothing to assert; adding one is a feature (Open question 2). Not written.

### 5. Locators
Roles and accessible names first (`getByRole('dialog')`, `banner`, `contentinfo`, `button` «Открыть меню»/«Закрыть меню»/«Купить»/«Оставить заявку»/«Принять», `listbox`, `option`, `group` «Код подтверждения»), the existing page objects (`SiteHeader`, `CookieBanner`, `CheckoutModal`, `ConfirmDialog`, `OtpStep`, `ContactFormPage`, `WalkPage`), and the existing test ids `ticket-total`, `checkout-modal-total`. Focus is checked through `locator.toBeFocused()` and `page.evaluate(() => document.activeElement)` only where no role locator can express it. **No new `data-testid`.** axe's own `target` selectors appear only in reports and the baseline.

### 6. Scan registry
`e2e/support/a11yScans.ts` (pure data): `A11Y_SCANS` is the list of scan keys, each with a path and an optional state (for example `'login:code-step'`, `'walk:checkout-modal'`). The baseline and the guard refer to it, so a typo cannot hide a violation, and a new public page not in the registry fails the existing `publicPages` guard extended in SC12.

## What to build

- `e2e/support/a11y.ts` (`A11Y_TAGS`, `runAxe`, `formatViolations`, `applyBaseline`, `expectNoA11yViolations`), `e2e/support/a11yBaseline.ts`, `e2e/support/a11yScans.ts`.
- Page-object additions only where missing: `SiteHeader` (focus order list), `CheckoutModal` (close button, quantity dropdowns), `OtpStep` helpers reused.
- Specs under `e2e/tests/a11y/`: `scan-public.spec.ts`, `scan-auth.spec.ts`, `scan-dialogs-forms.spec.ts`, `scan-admin.spec.ts`, `keyboard-header.spec.ts`, `keyboard-phone-menu.spec.ts`, `keyboard-dialogs.spec.ts`, `keyboard-controls.spec.ts`, `focus-visible.spec.ts`.
- `playwright.config.ts`: the `a11y` project. `package.json`: `@axe-core/playwright` as a devDependency (lockfile updated). Docs: `docs/developer-guide.en.md` and `.ru.md` §12.
- **App changes the fixes would need** (each only after the owner approves the row; none is made before its failing test is committed): `components/Header.tsx` (`aria-expanded`, `aria-controls`, overlay `role="dialog"` with a label, focus in/trap/return via `useFocusTrap`); `components/ui/modal/Modal.tsx` and `components/purchase/CheckoutModal.tsx` (restore focus to the trigger on close); `components/ui/dropdown/Dropdown.tsx` (keyboard option selection, unique trigger id); plus whatever the red phase triage marks "fix now" (likely `htmlFor`/`id` in `app/admin/walks/_sections/*` and the expedition form sections, and `aria-label`s).

## Success criteria
`E` = Playwright spec under `e2e/tests/a11y/`; `V` = Vitest file under `__tests__/`. "Clean" = `expectNoA11yViolations` passes (no violation outside the baseline, no stale baseline entry).

**Automated scans (desktop 1280 unless stated)**
- [ ] **SC1** (`V __tests__/e2e/a11y.test.ts`): `A11Y_TAGS` equals exactly `wcag2a, wcag2aa, wcag21a, wcag21aa`; `formatViolations` prints rule id, impact and target per line, most severe first, and `''` for none; `applyBaseline` removes only an exact (scan, rule, target) match, reports a stale entry, and never baselines a `critical` result; the helper adds no `disableRules` or `exclude`.
- [ ] **SC2** (`V __tests__/e2e/a11yBaseline.test.ts`): every baseline entry has `reason` and `tracking`, a known `scan` key, a well-formed `rule`, a non-empty target without `*`, and no duplicates; `A11Y_BASELINE.length <= A11Y_BASELINE_CEILING`; the count of `test.fixme` in `e2e/tests/a11y/` is at most the approved number and each has a reason text.
- [ ] **SC3** (`E scan-public.spec.ts`): clean for the 14 `STATIC_PUBLIC_PAGES`, `/walks/e2e-buy-walk`, `/walks/e2e-sold-out-walk`, `/expeditions/e2e-expedition` and `/birdid`; and, at 360 px (Galaxy S8), clean for `/`, `/walks/e2e-buy-walk` and `/private-consultations`. On `/oferta` the hidden duplicate `h1` is not a violation.
- [ ] **SC4** (`E scan-auth.spec.ts`; guest, `isolateIp`): clean for `/login` (email step) and `/login` code step, `/register` (name and email step) and `/register` code step, each reached by the real flow (the same inputs the P1 auth specs use, a tagged unique email, one code request per step); also clean with a visible form error (an invalid email) on `/login`.
- [ ] **SC5** (`E scan-dialogs-forms.spec.ts`): clean for: the walk checkout form on `/walks/e2e-buy-walk` with a ticket chosen; the `CheckoutModal` open (logged-in buyer, nothing submitted, no `/api/checkout` request); the contact modal on `/private-consultations`; the expedition waiting-list form on `/expeditions/e2e-expedition`; the home page with the cookie banner showing (`cookieConsent: 'unset'`, banner visible); a confirm dialog («Удалить вопрос?» on `/admin/faq`, a tagged row inserted through `pg` and removed after, nothing confirmed). No scan submits a form. *Admin parts removed 2026-12-24 (admin a11y out of scope, owner decision).*
- [ ] **SC6** — *Removed 2026-12-24: admin a11y is out of scope (owner decision); `scan-admin.spec.ts`, the admin FAQ dialog scan and the `admin:*` baseline entries were deleted.* Original: (`E scan-admin.spec.ts`; admin state): clean for the 8 pages of `admin-pages.spec.ts` (`/admin/walks`, `orders`, `users`, `requests`, `expeditions`, `faq`, `team`, `alerts`), the forms `/admin/walks/new`, `/admin/expeditions/new`, `/admin/faq/new`, `/admin/team/new`, and the edit pages of the seeded buy walk and `E2E_EXPEDITION` (first tab). Unlabeled admin form fields are expected to dominate the red-phase result.

**Keyboard and focus**
- [ ] **SC7** (`E keyboard-header.spec.ts`; guest, desktop): from a fresh `/`, Tab order is the logo link, «Прогулки», «Экспедиции», «Частные», «Книга», «О проекте», «Войти», in that order, before any page content; Shift+Tab walks back; Enter on «Прогулки» lands on `/walks`. `getByRole` finds exactly one `banner` and one `contentinfo`. (A `main` landmark is not asserted: the site layout has none, and it is a best-practice rule, Open question 4.)
- [ ] **SC8** (`E focus-visible.spec.ts`): after keyboard focus (Tab, not click), each of these shows a visible indicator (`outline-style` not `none` with width above 0, or a non-empty `box-shadow`): the header links and «Войти», the «Купить» button, a quantity trigger, the cookie banner buttons, the `/login` email input, a code box, the dialog's close button, and the admin sidebar's first link. The failure names the control. *Admin parts removed 2026-12-24 (admin a11y out of scope, owner decision).*
- [ ] **SC9** (`E keyboard-phone-menu.spec.ts`; 360 px): «Открыть меню» has `aria-expanded="false"` closed and `"true"` open with `aria-controls` pointing at an existing element; opening by Enter or Space puts focus inside the overlay (a control within it); Tab and Shift+Tab never leave the overlay (10 presses each way); Escape and «Закрыть меню» close it and focus returns to «Открыть меню» (`toBeFocused`); the overlay is exposed as `getByRole('dialog')` with an accessible name. **Fails today** (Finding 1): fix per Decision 4.
- [ ] **SC10** (`E keyboard-dialogs.spec.ts`): for the checkout modal (`/walks/e2e-buy-walk`, buyer, from «Купить»), the contact modal («Оставить заявку») and the FAQ delete confirm: opening moves focus to a control inside `getByRole('dialog')`; 10 Tab and 10 Shift+Tab presses never put focus outside it; Escape closes it; **focus is then on the control that opened it**. The first three assertions pass today, the last fails today (Finding 3): fix per Decision 4. *Admin parts removed 2026-12-24 (admin a11y out of scope, owner decision).*
- [ ] **SC11** (`E keyboard-controls.spec.ts`): *Quantity dropdown* (`/walks/e2e-buy-walk`, buyer): Tab reaches a trigger; Enter opens it (`aria-expanded="true"`, a `listbox` with `option`s visible, the selected one `aria-selected`); Escape closes it and focus is on the trigger; reopened, ArrowDown then Enter picks the next quantity, the list closes, focus is on the trigger and `ticket-total` shows the new total. *Code boxes* (`/login` code step, `isolateIp`): typing `1` in box 1 focuses box 2; Backspace in an empty box 3 focuses box 2; ArrowLeft and ArrowRight move one box; pasting `12a3` into box 1 fills `1`, `2`, `3` (the letter dropped) and focuses box 4, with no request sent (not a full code). The Enter/Escape part passes today; ArrowDown+Enter fails today (Finding 4).

**Infrastructure**
- [ ] **SC12** (`V __tests__/ci-workflows.test.ts`, `V __tests__/e2e/publicPages.test.ts`, `V __tests__/e2e/a11yScans.test.ts`; docs; gate): the E2E job's command is exactly the ten `--project` flags in Decision 3, after the seed (twice) and build steps; `playwright.yml` still runs only `--project=smoke`; the `a11y` project exists with Desktop Chrome and `cookieConsent: 'accepted'`; every `STATIC_PUBLIC_PAGES`/`DETAIL_PAGES` entry has a scan in `A11Y_SCANS` (a new public page cannot skip the a11y scan); `package.json` lists `@axe-core/playwright` under `devDependencies`; docs `.en.md` and `.ru.md` (identical) §12 describe the project, the baseline rule and how to add or remove an entry. `pnpm test:run`, `pnpm lint`, `pnpm typecheck` pass and the job passes on a PR into `staging` with `retries: 1` in under 25 minutes.

## Red phase (how real results become fixes or baseline entries)
1. Commit the helper, the guards and the specs with an **empty baseline** and the `a11y` project: the scans fail with the real list (a failing-tests checkpoint as CLAUDE.md requires; this is the only time the CI job is red on purpose).
2. Run `pnpm exec playwright test --project=a11y` against the local build and collect the reports (the JSON attachments hold the full results). Group by (rule, component) into a triage table in `dev/specs/e2e-p4-a11y/triage.md` (one row per group: rule, impact, pages, targets count, proposed outcome Fix / Baseline / Finding, files for a fix, reason).
3. **Stop for the owner to approve each row** (a second mini-gate). Approved fixes: failing test already exists, change the app, scan turns green. Approved baseline rows: written to `a11yBaseline.ts` with reason and tracking, ceiling set to the count. Findings: copied into this spec.
4. Only after approval is the suite required to be green. The keyboard tests (SC9 to SC11) follow the same rule, per Decision 4.

## Edge cases
- Dialog and menu states are scanned open; closed states are covered by the page scan.
- A scan of a page with a lazy image or iframe waits for the bottom scroll; third parties are stubbed by the existing `health` rules, which the scan specs reuse (axe does not need them).
- Axe results change between axe versions: `@axe-core/playwright` is pinned with an exact version (no caret), and upgrading it is a deliberate PR that may add rules. A dependabot bump that adds violations fails the job on purpose.
- Dynamic ids (React `useId`) make axe targets unstable: if a baseline target contains one, record the nearest stable selector axe offers, or fix the element instead.
- The seeded `E2E_EXPEDITION` has no ticket types (waiting-list form shows); its checkout modal does not exist, so SC5 and SC10 use the buy walk.
- `/birdid` and the detail pages need the seed: the project fails with the missing row's name, as in `pages`.
- The cookie banner is hidden on every page scanned with `cookieConsent: 'accepted'`; SC5 scans it explicitly with `'unset'`.

## Error cases
- A new violation on a scanned page: the test fails with `rule-id [impact] target`, the help URL and the page key.
- A stale baseline entry: the scan fails naming the entry.
- A baseline entry without reason or tracking, or the ceiling exceeded: the Vitest guard fails in `pnpm test:run`.
- Axe itself throws (page closed, navigation during scan): the test fails with that error, not as "clean".
- Focus ends on `body` after a dialog closes: SC10's message names the trigger that should hold it.
- The code-box test would submit a code: it uses 3 digits, so no request goes out; the test fails if a request to the auth API is seen.

## Out of scope
- `best-practice` and WCAG 2.2 / AAA rules; screen-reader output and live-region content; zoom, text-spacing and orientation checks; Firefox and WebKit.
- A skip link (feature), route-change focus management, and the `prefers-reduced-motion` behaviour of CSS animations (only 3 files handle it; no framer/motion code to test): possible later spec.
- Axe on staging (the project is local only); axe on the stub payment page, `/checkout/return`, `/profile`, password-reset pages.
- Fixing anything the red-phase triage does not mark "fix now"; redesigning colours; rewriting the admin forms.
- Admin MultiSelect/StatusPicker/RequestsFilters keyboard behaviour (other listboxes with `aria-expanded`): scanned in their closed state only.

## Findings (not in scope unless the triage says "fix now")
1. **Phone menu has no `aria-expanded`, dialog role, focus move, trap or return** (P2 Finding 3). Covered by SC9.
2. **No skip link**; the first Tab stop is the logo, and every page repeats the 7 header stops.
3. **Neither modal restores focus** to its trigger; the unused `useFocusTrap` hook already does it. Covered by SC10.
4. **The quantity dropdown cannot be operated by keyboard past opening it** (options are `li` with no focus or key handlers): a keyboard user cannot buy a ticket. Covered by SC11.
5. **Admin walk and expedition form labels are unassociated** (P3 Finding 1, P3c Finding 10): expected as many `label` entries or fixes in SC6.
6. **`outline: none` in 13 CSS files**: SC8 checks only the listed controls; other controls are unchecked.
7. **Duplicate trigger ids** in `Dropdown` when two dropdowns share a value.
8. **`/oferta` unfilled placeholders** and the duplicated hidden `h1` (P2 Findings 5, 9): not an axe issue, noted.
9. **`eslint-plugin-jsx-a11y`** (probably the source of `axe-core` in the lockfile) was not verified to be enabled in `eslint.config`; static a11y lint is a separate decision.

## Technical notes
**Files likely affected:** `package.json`, `pnpm-lock.yaml`, `playwright.config.ts`, `.github/workflows/ci.yml`, `__tests__/ci-workflows.test.ts`, `__tests__/e2e/{a11y,a11yBaseline,a11yScans,publicPages}.test.ts`, `e2e/support/{a11y,a11yBaseline,a11yScans}.ts`, `e2e/pages/{SiteHeader,CheckoutModal}.ts`, `e2e/tests/a11y/*.spec.ts`, `docs/developer-guide.{en,ru}.md`, `dev/specs/e2e-p4-a11y/triage.md`; app files only as in "App changes" above (`components/Header.tsx`, `components/ui/modal/Modal.tsx`, `components/purchase/CheckoutModal.tsx`, `components/ui/dropdown/Dropdown.tsx`, `hooks/useFocusTrap.ts`, admin form sections).
**Constraints:** no app change without an approved triage row and a committed failing test; read-only scans (no form submitted, no payment); no new seed rows (one tagged FAQ row via `pg`, deleted after); roles first, no new `data-testid`; no blanket disable anywhere.
**Dependencies:** `@axe-core/playwright` (exact version, devDependency; check the current version and Playwright 1.66 compatibility with Context7 when implementing); existing `@playwright/test`.

## Open questions
1. **Violation policy:** do you accept C (baseline plus fix-first for small items, the triage mini-gate, the ceiling guard)? Should critical impact be unbaselinable (proposed yes)?
2. **Skip link:** add one (a small feature: a visually hidden link at the top of the layout, a `main` target) as part of this work, or leave as a Finding?
3. **Quantity dropdown keyboard support:** fix in this PR (default) or `test.fixme` plus a separate spec?
4. **Best-practice rules:** add a non-failing report-only axe run with the `best-practice` tag for information, now or later?
5. **Same job or separate job** (default: same job, +3 to 4 minutes). Is a new required check acceptable if the time grows?
6. **Registration code step** needs one code request per scan: acceptable on top of P1's rate limits (each test has its own IP), or should it reuse a stubbed response?
