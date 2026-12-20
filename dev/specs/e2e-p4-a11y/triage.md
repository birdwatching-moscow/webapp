# e2e-p4-a11y — red-phase triage

Run: `pnpm exec playwright test --project=a11y --retries=0`, local production build, fresh `pnpm e2e:seed`, 2026-12-20.
Result: **61 passed, 29 failed**. 18 axe scans fail with 70 violation nodes; 11 keyboard tests fail.

Every row needs the owner's approval (spec "Red phase", step 3) before anything is fixed or baselined.

**Approved 2026-12-20:** all rows as proposed; Q1 → (a) fix the admin form labels in this PR; Q2 → yes; test-code fixes 1–5 accepted (including the widened SC8 indicator check).

## Axe violations

| # | Rule | Impact | Scans | Nodes | Component | Proposed | Files for a fix | Reason |
|---|------|--------|-------|-------|-----------|----------|-----------------|--------|
| A1 | `aria-required-children` | critical | home, home:mobile, home:cookie-banner, walks | 4 | `WalksTable` `div[role="list"]` whose children are links, not list items | **Fix** | `components/WalksTable/WalksTable.tsx`, `WalkRow.tsx` (and `walks-page/WalksExpandable.tsx`) | Mechanical: give rows `role="listitem"`, or drop `role="list"`. Critical issues cannot be baselined |
| A2 | `label-content-name-mismatch` | serious | home, home:mobile, home:cookie-banner, walks | 16 | `WalkRow` link has `aria-label={walk.title}`, which hides the date, place and price a sighted user reads | **Fix** | `components/WalksTable/WalkRow.tsx` | One line: remove the `aria-label` so the visible text is the name |
| A3 | `label` | critical | admin:walks:new, admin:walks:edit, admin:expeditions:new, admin:expeditions:edit | 17 | Walk/expedition form fields (description textarea, start/end date inputs, place, readonly seats) with no associated `<label>` (spec Finding 5) | **Decide** (see Q1) | `app/admin/walks/**`, `app/admin/expeditions/**` form components | The spec planned to baseline these, but the approved guard says critical issues can't be baselined |
| A4 | `select-name` | critical | admin:walks:new, admin:walks:edit, admin:team:new | 3 | Guide `<select>` (walk form) and network `<select>` (team form) with no name | **Decide** (with A3) | same forms + `app/admin/team/**` | Same conflict as A3 |
| A5 | `label-content-name-mismatch` | serious | admin:walks:new, admin:expeditions:new, admin:team:new | 3 | `ImageUpload` drop zone: `role="button"` with an `aria-label` that doesn't contain its visible text | **Fix** | `components/admin/ImageUpload.tsx` | One component, one attribute |
| A6 | `scrollable-region-focusable` | serious | walk:buy-walk:mobile | 1 | `PrivateHighlights` `ul.scroll-x` scrolls sideways but can't be reached by keyboard | **Fix** | `components/private/PrivateHighlights.tsx` | `tabIndex={0}` + `aria-label` on the list |
| A7 | `link-in-text-block` | serious | certificates, oferta, private-parks, birdid, expedition, expedition:waiting-list, private-consultations:contact-modal, home:cookie-banner | 10 | Links inside text marked only by colour: global `.text-link`, `ConsentCheckbox` link, cookie-banner link | **Baseline** | (fix would be `app/globals.css`, `ConsentCheckbox.module.css`, `cookie-consent` CSS) | Design decision: underline links in running text, or raise contrast to 3:1 against the body text |
| A8 | `color-contrast` | serious | admin:users | 7 | `USER` role badge | **Baseline** | — | Palette decision |
| A9 | `color-contrast` | serious | admin:walks:new, admin:expeditions:new, admin:team:new | 3 | `ImageUpload` hint "JPEG, PNG, WebP · до 5 МБ" | **Baseline** | — | Palette decision |
| A10 | `color-contrast` | serious | home, home:mobile | 6 | Apple Podcasts embed `<iframe>` (third-party content) | **Baseline** | — | We can't change third-party content. Needs the helper fix in Q2 first |

If approved as proposed: **Fix** A1, A2, A5, A6 (24 nodes, 5 small files); **Baseline** A7 to A10 (26 entries); A3 and A4 (20 nodes) wait on Q1.

## Keyboard tests (Decision 4)

| # | Test | Failing tests | Proposed | Files | Note |
|---|------|---------------|----------|-------|------|
| K1 | SC9 phone menu: `aria-expanded`/`aria-controls`, `role="dialog"` with a name, focus in, Tab/Shift+Tab trap, focus return from «Закрыть меню» | 7 of 8 | **Fix** | `components/Header.tsx` (+ `hooks/useFocusTrap.ts`) | Finding 1. Escape already closes the menu and returns focus |
| K2 | SC10 focus return after Escape: contact modal and FAQ delete confirm | 2 of 12 | **Fix** | `components/ui/modal/Modal.tsx` (shared by `ContactModal` and `app/admin/faq/FaqList.tsx`) | Finding 3 is partly wrong: `components/purchase/CheckoutModal.tsx`, which has its own implementation, **already returns focus**. Opening, trapping and Escape pass in all three dialogs |
| K3 | SC11 quantity dropdown: ArrowDown + Enter picks the next quantity | 1 of 4 | **Fix** | `components/ui/dropdown/Dropdown.tsx` | Finding 4: options have no key handling, so a keyboard user can't buy a ticket. Enter opens it and Escape returns focus already |

Passing as specified: SC7 header (tab order, Shift+Tab, Enter, landmarks), SC8 focus indicators (all listed controls), SC11 OTP boxes (digit, Backspace, arrows, paste), every other scan (public pages, auth steps, checkout form and modal, admin lists except users, FAQ new, FAQ confirm).

## Outcome (implemented 2026-12-20)

- **Fixed:** A1, A2 (`WalksTable`, `WalksExpandable`, `WalkRow`); A3, A4 (labels tied to their fields with `useId`/`htmlFor` across the walk sections and the expedition new/edit forms; checkbox and difficulty groups get `role="group"` with `aria-labelledby`; the team profile select and URL get names); A5 (`ImageUpload`: visually hidden "Загрузить фото" replaces the `aria-label`, so the name contains the visible text); A6 (`PrivateHighlights` list is focusable and named); K1 (`Header`: `aria-expanded`, `aria-controls`, overlay `role="dialog"` named «Меню», `useFocusTrap`); K2 (`Modal` uses `useFocusTrap` instead of its own trap, which restores focus); K3 (`Dropdown`: roving focus over options, arrows/Home/End/Enter/Space, focus back to the trigger).
- **Baselined:** 20 entries (A7: 10, A8: 1, A9: 3, A10: 6); `A11Y_BASELINE_CEILING = 20`, now written in `__tests__/e2e/a11yBaseline.test.ts` as the spec requires (it had been in the data file).
- **Change from the approved table, A8:** the users scan now loads `/admin/users?q=e2e-buyer@example.test`. The unfiltered list is newest-first and `admin-edit` changes roles, so in CI the seven `nth-child` row targets would have shifted and gone stale. A single seeded USER row still shows the same badge, so A8 is 1 entry instead of 7.
- **Q2:** `formatViolations` and `applyBaseline` join the target parts with ` >>> ` (test-first, commit `c13dac5`).
- `pnpm exec playwright test --project=a11y`: 90 passed.

## Questions for the owner

- **Q1 (A3, A4):** Critical issues can't be baselined, yet the spec planned to baseline the admin form labels. Choose one: (a) fix them in this PR (label associations across the walk, expedition and team forms; the spec listed "rewriting the admin forms" as out of scope, but `htmlFor`/`id` isn't a rewrite); (b) allow critical baseline entries for these 20 nodes only; (c) move the four admin form scans to a follow-up spec. Recommendation: (a).
- **Q2 (A10):** Inside an iframe, axe reports the target as `['iframe', '<inner selector>']`. `formatViolations` and `applyBaseline` only use `target[0]`, so all 6 nodes share the target `iframe`. The guard rejects duplicate entries, so they can't be baselined one by one. Proposed helper fix: join the target parts with ` >>> ` (axe's own notation). Same test, with a new Vitest case first.

## Test-code fixes made during the run (uncommitted, for review)

None of them weakens a check of the app; each one corrects something the test got wrong:
1. `scan-public.spec.ts`: Playwright refuses `test.use({ ...devices['Galaxy S8'] })` inside a `describe` (`defaultBrowserType` forces a new worker), so the whole project failed to load. The test now spreads only viewport, userAgent, deviceScaleFactor, isMobile and hasTouch. The spec's §3 text recommends the pattern that fails.
2. `keyboard-header.spec.ts`, `focus-visible.spec.ts`: nav links are looked up inside `banner`, because the footer repeats them (strict-mode error).
3. `keyboard-controls.spec.ts`, `focus-visible.spec.ts`: an unknown email lands on «Регистрация», not the code step. The tests now fill the name and request the code with a fresh `uniqueEmail`. The focus test no longer requests a code for the seeded `e2e-login@`, which `auth/code-login` uses (one code request per email per run).
4. `scan-admin.spec.ts`: walk and expedition forms have no `h1`, so the scan now waits for hydration through `AdminWalkForm`/`AdminExpeditionForm` (as `admin-edit` does) and for `main`.
5. `focus-visible.spec.ts`, SC8 helper: the control is focused **by keyboard** (Shift+Tab away, Tab back), so `:focus-visible` applies as it would for a keyboard user. The helper then compares outline, box-shadow and border with the unfocused state, after transitions finish. Before, it counted only outline/box-shadow. That missed the inputs' and OTP boxes' focus border, and a programmatic `.focus()` after a mouse click didn't trigger `:focus-visible` on buttons. **This one widens what counts as an indicator (a border change now passes): please confirm.**
