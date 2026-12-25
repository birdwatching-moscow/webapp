# Spec: BirdID application form (internal, in a modal)

**Goal:** The BirdID page has its own application form. «Заполнить форму» opens it in a modal
instead of sending visitors to Google Forms. Each application is stored as a new request type,
`BIRDID`, so it shows up in «Заявки» and the team's email like any other request.

---

## Story

As a visitor of /birdid, I want to fill in the BirdID application on the site in a modal,
so that I don't have to leave for Google Forms, and the team gets every application in «Заявки».

---

## Decisions (agreed with the human)

| Question | Decision |
|---|---|
| Storage | No new columns. The server validates each field, then writes the answers into `Request.message` as «Вопрос: ответ» blocks. The admin modal (`white-space: pre-wrap`), the Excel export and the email work without changes. |
| CTA / `formUrl` | The button always shows and always opens the modal. `BirdId.formUrl` is **removed**: column, admin field, types, docs. |
| Title and status | Registration open (`BirdId.registrationOpen`) → title «Запись на {BirdId.title}», status `OPEN`. Registration closed → title «Запись в лист ожидания на следующий поток BirdID», status `WAITLIST`. **The server decides the status** from the database, never from the browser. |
| Car question | One radio group: «Да» / «Нет» / «Есть права». |
| Required | **All 16 questions are required**, including the two that are optional in Google Forms («Откуда вы узнали…» and «Если Вам хочется что-то ещё…»). |

---

## What to build

### 1. Data model

- `RequestType` gets `BIRDID`. `lib/enums.ts` mirrors it.
- `BirdId.formUrl` is dropped.
- Migration `…_birdid_application_form`:

```sql
ALTER TYPE "RequestType" ADD VALUE 'BIRDID';
ALTER TABLE "BirdId" DROP COLUMN "formUrl";
```

Data loss: only the stored Google Form link. Nothing else reads it.

### 2. The questions (source: the Google Form «Запись в лист ожидания на курс BirdID 2027»)

Keep them in one place, `lib/birdid-application.ts`. Labels are verbatim from the Google Form.

| # | Field | Question (label) | Control | Rules |
|---|---|---|---|---|
| 1 | `email` | Имейл адреса | `type="email"` | `emailField` (same as other forms), ≤ `MAX_EMAIL` |
| 2 | `name` | ФИО | text | 1–`MAX_REQUEST_NAME` (50) chars after trim |
| 4 | `birthDate` | Дата рождения | `type="date"` | `YYYY-MM-DD`, a real calendar date, ≥ `1900-01-01` and before today (Moscow) |
| 5 | `phone` | Мобильный телефон | `type="tel"` | only digits, spaces, `+`, `-`, `(`, `)`; 10–15 digits in total |
| 6 | `education` | Образование | text | 1–200 chars |
| 7 | `profession` | Профессия | text | 1–200 chars |
| 8 | `city` | Текущее место жительства (город) | text | 1–200 chars |
| 9 | `motivation` | Почему вы решили принять участие в тренинге? Опишите ваши интересы и ожидания. | textarea | 1–2000 chars |
| 10 | `birdExperience` | Каков ваш опыт в отношении птиц? Например, бердвотчинг, фотография птиц, подкармливание птиц, волонтерство на биостанциях, участие в экспедициях и т.д. Ничего страшного, если такого опыта нет. | textarea | 1–2000 chars |
| 11 | `car` | Есть ли у вас машина, которую вы готовы использовать для логистики во время курса? | radio | `YES` «Да» / `NO` «Нет» / `LICENSE` «Есть права» |
| 12 | `accommodation` | Какие варианты проживания вас устроят? | checkboxes | ≥ 1, no duplicates: `HOTEL` «Гостиница», `GUESTHOUSE` «Гостевой домик со всеми удобствами», `GUESTHOUSE_OWN_GEAR` «Гостевой домик, пенка и спальник свои», `TENT` «Палатка», `ANYTHING` «Я самый неприхотливый на свете человек» |
| 13 | `binoculars` | Есть ли у вас подходящий бинокль? Обычно для бердвотчинга используют бинокли 8х40. | radio | `YES` «Да» / `NO` «Нет» |
| 14 | `homework` | Готовы ли вы тратить хотя бы 30 минут на выполнение домашнего задания? | radio | `YES` «Да» / `NO` «Нет» |
| 15 | `source` | Откуда вы узнали о курсе BirdID? | text | 1–200 chars |
| 16 | `readiness` | И последний вопрос: осознаёте ли вы, что придётся вставать в 4-5 утра, ходить по 10-15 км и проводить за этим занятием большую часть выходных? Вы точно уверены в своих силах? | textarea | 1–2000 chars |
| 17 | `about` | Если Вам хочется что-то ещё нам рассказать о себе, пишите сюда: | textarea | 1–2000 chars |

Every text answer is trimmed. An answer that is only whitespace counts as empty.

### 3. API: `POST /api/requests`

- `lib/validation/requests.ts`: add a `.strict()` `birdIdRequestSchema` (`type: 'BIRDID'`, the 16 fields above, `_hp`) to the discriminated union. `message` and `expeditionId` are **not** accepted for `BIRDID` (400).
- The schema lives where the client form can import it too, so the browser checks exactly the same rules.
- Route, for `BIRDID`:
  - reads `BirdId` (`select: { title, registrationOpen }`): open → `OPEN`; closed or no record → `WAITLIST`;
  - `name` = ФИО, `email` = email, `message` = `formatBirdIdMessage(data)`;
  - team email label: `REQUEST_TYPE_LABEL.BIRDID = 'Заявка на BirdID'`; the confirmation email to the applicant uses the modal title (open: «Запись на {title}», closed: «Запись в лист ожидания на следующий поток BirdID»).
- Honeypot, rate limit (`checkContactFormRateLimit`) and the 500 path stay shared with the other types.

`formatBirdIdMessage(data): string` (pure, in `lib/birdid-application.ts`): a block for each of the 16
questions in table order: `{label}\n{answer}`, blocks separated by an empty line. Choice values are
shown by their Russian labels, accommodation values joined by `, ` in table order. The birth date is
shown as `ДД.ММ.ГГГГ`.

### 4. Team email

`contactRequestTemplate` (HTML part): line breaks in `message` become `<br>` after escaping. Today
they collapse into one line. This applies to every request type. The text part is unchanged.

### 5. Public page `/birdid`

- New client island `components/birdid/BirdIdApplyButton.tsx`: renders «Заполнить форму» (`Button`, `size="lg"`, `fullWidth`) and opens `BirdIdApplicationModal`. The modal's form is loaded with `next/dynamic` on first open, so the 16-field form is not in the initial bundle.
- `BirdIdApplyButton` props: `courseTitle: string` (`BirdId.title`), `registrationOpen: boolean`. It passes them to `BirdIdApplicationModal` (`open`, `onClose`, `courseTitle`, `registrationOpen`). The modal works out its title with `birdIdFormTitle(registrationOpen, courseTitle)` (pure, in `lib/birdid-application.ts`) and picks the open or closed success text.
- `BirdIdHeroInfo` and `BirdIdInterested` stay Server Components. They lose `formUrl` and **always** render `BirdIdApplyButton`. `BirdIdHeroInfo` gets `registrationOpen` (it already has `title`); `BirdIdInterested` gets `title` and `registrationOpen`.
- Modal (`components/ui/modal/Modal`, same frame as `ContactModal`):
  - header: the form title, and the subtitle «Для того, чтобы подать заявку на обучение BirdID, заполните анкету.»;
  - every question has a visible `<label>` (text, date, tel, textarea) or `<fieldset>`+`<legend>` (radio, checkboxes); placeholders are not labels;
  - `name`/`email` are prefilled from the session when signed in;
  - honeypot `_hp`, and the same required `ConsentCheckbox` as the other forms;
  - empty required answer → «Обязательный вопрос» under that question; a format error → a specific message (e.g. «Только латинские буквы», «Укажите дату в прошлом», «Проверьте номер телефона»); too long → `CONTACT_FORM_LABELS.tooLong(...)`. No `maxLength`, so pasted text is never cut silently;
  - on a failed submit, focus moves to the first invalid question; errors use `role="alert"`/`aria-describedby` like `ContactForm`;
  - 429 → the existing «too many requests» state with minutes from `Retry-After`; other errors → `CONTACT_FORM_LABELS.serverError`;
  - success text (draft copy, to be approved):
    - open: «Спасибо! Мы получили вашу анкету и напишем вам на почту, чтобы договориться о собеседовании.»
    - closed: «Спасибо! Мы добавили вас в лист ожидания и напишем, когда откроется запись на следующий поток.»
- Styles: CSS Modules, mobile-first (`min-width` only), the submit button full width on mobile.

### 6. Admin

- `/admin/requests`:
  - `TYPE_LABELS.BIRDID = 'BirdID'`;
  - `STANDALONE_TYPES` = `EXPEDITION, BIRDID, CERTIFICATE, QUESTION`; «Выбрать все» selects all 7;
  - `StatusPicker`: `BIRDID` gets the «Лист ожидания» option, like `EXPEDITION`;
  - Excel export and the modal need no other change (they use `TYPE_LABELS` and `message`).
- `/admin/analytics` «Заявки по типам»: gets a «BirdID» row with no code change (it lists `Object.values(RequestType)` with `TYPE_LABELS`).
- `/admin/birdid`: remove the «Ссылка на форму» field, its validation, and `formUrl` from `BirdIdInput`/`_actions.ts`/`lib/birdid.ts`.
- Manual (`lib/admin/manualContent.ts`): in the requests intro add «анкеты на курс BirdID». In the
  BirdID section add «Кнопка «Заполнить форму» открывает анкету на сайте. Пока запись закрыта,
  анкеты попадают в «Заявки» со статусом «Лист ожидания».»
- Docs: `docs/developer-guide.en.md` and `.ru.md` (kept identical): the `BirdId` row says
  «registration via the on-site form (request type `BIRDID`)» instead of `formUrl`.

---

## Edge cases

- Registration is switched off in the admin between page load and submit → the server saves `WAITLIST`. The success text the visitor sees may be the "open" one; acceptable.
- No `BirdId` record → the page doesn't render the hero/Interested blocks (as today). A direct POST with `BIRDID` → 201, status `WAITLIST`.
- `accommodation` with every option selected → valid.
- Signed-in user changes the prefilled email → the typed email is used.
- Old tab after deploy still has the Google Form link → it keeps working on Google's side; nothing to do.
- `birthDate` = today → rejected («в прошлом»); `1900-01-01` → accepted.
- Phone `+7 (999) 123-45-67` → valid; `8 999 123 45 67` → valid.

## Error cases (all → 400, nothing written)

- Any of the 16 fields missing, empty, or whitespace-only.
- `accommodation: []`, a duplicate value, or an unknown value; `car: 'MAYBE'`.
- `birthDate: '2026-02-30'`, `'30.01.1990'`, or a future date.
- `phone: 'call me'` or 9 digits.
- A `latinName` field (the question was removed; strict schema).
- A text answer over its limit.
- `BIRDID` body with `message` or `expeditionId` (strict schema).

---

## Success criteria

- [x] SC1 `POST /api/requests` with a valid `BIRDID` body while `registrationOpen = true` → 201; `prisma.request.create` gets `type: 'BIRDID'`, `status: 'OPEN'`, `expeditionId: null`, `name` = ФИО, `email`, and `message` = `formatBirdIdMessage(body)`.
- [x] SC2 Same with `registrationOpen = false` → `status: 'WAITLIST'`; with no `BirdId` record → `WAITLIST`.
- [x] SC3 Each error case above → 400 and `request.create` not called (one test per bullet, table-driven).
- [x] SC4 `BIRDID` team email: subject `{ФИО} — Заявка на BirdID`. The confirmation email's subject names the open/closed title.
- [x] SC5 `contactRequestTemplate` HTML turns `a\nb` into `a<br>b`, and still escapes `<script>`.
- [x] SC6 `formatBirdIdMessage` returns the 16 blocks in table order, with Russian choice labels, accommodation joined by `, ` in table order, and birth date `ДД.ММ.ГГГГ`.
- [x] SC7 `birdIdFormTitle(true, 'BirdID 2027')` → `Запись на BirdID 2027`; `birdIdFormTitle(false, …)` → `Запись в лист ожидания на следующий поток BirdID`.
- [x] SC8 `BirdIdHeroInfo` and `BirdIdInterested` render a «Заполнить форму» **button** (not a link to an external URL), whatever registration says.
- [x] SC9 Clicking it opens a dialog with the given title, the subtitle and all 16 questions, each reachable by its label (`getByLabelText` / `getByRole('group', { name })`).
- [x] SC10 Submitting the empty form shows «Обязательный вопрос» for each of the 16 questions plus the consent error, sends no request, and focuses the first question.
- [x] SC11 Filling every field validly and submitting calls `submitContactRequest` once with `type: 'BIRDID'` and the 16 fields (no `message`), then shows the success text for the open or closed case.
- [x] SC12 429 → rate-limit state with minutes from `Retry-After`; 500 → `CONTACT_FORM_LABELS.serverError`.
- [x] SC13 Signed in → ФИО and email are prefilled from the session.
- [x] SC14 Admin: `TYPE_LABELS.BIRDID === 'BirdID'`; the type filter lists «BirdID»; «Выбрать все» selects 7 types; `parseRequestsParams` keeps `BIRDID`; `StatusPicker` for a `BIRDID` request offers «Лист ожидания»; analytics `requests.byType` has 7 entries, including `BIRDID`.
- [x] SC15 `/admin/birdid` has no «Ссылка на форму» field, and `saveBirdId` saves without `formUrl`; `formUrl` no longer appears in `app/`, `components/`, `lib/`, `prisma/schema.prisma`, `docs/`.
- [x] SC16 Migration SQL adds `BIRDID` and drops `BirdId.formUrl`. `pnpm test:run`, `pnpm lint`, `pnpm typecheck` pass.

### Note on existing tests

`__tests__/admin/birdid-actions-zero-price.test.ts` and `birdid-ticket-zero-price.test.tsx` build a
`BirdIdInput` with `formUrl`. Removing the field from the type means **deleting that one fixture
line**; the assertions stay. Two tests pin the old set of six request types and are updated to the
new seven: `__tests__/schema/private-request-types-schema.test.ts` (the exact enum list gets `BIRDID`
appended), `__tests__/admin/analytics-queries.test.ts` (`byType` length 6 → 7) and
`__tests__/admin/analytics-compute.test.ts` (the exact `byType` list gets `BIRDID` appended; found
during implementation, approved by the human). This is listed
here so it's not mistaken for weakening a test.

---

## Change 2026-12-25 (human request, after the PR was opened)

1. **«Имя и фамилия латиницей» is removed.** The form has 16 questions. `latinName` is no longer part of
   the schema, so a body that still sends it (an old open tab) → 400 by the strict schema.
2. **Every question is shown as required.** Validation already required all of them; now the form says so:
   - text inputs, textareas and the radio inputs carry the `required` attribute (the form keeps
     `noValidate`: our own messages are shown, not the browser's);
   - the accommodation checkboxes can't use `required` (it would make every box mandatory), so the
     group gets a visible hint «Выберите хотя бы один вариант», linked with `aria-describedby`;
   - each question label gets a visual `*` from CSS (`content: '*' / ''`, hidden from screen readers,
     which already hear "required").

- [x] SC17 The form has no «Имя и фамилия латиницей» field; `POST /api/requests` with `latinName` → 400; `formatBirdIdMessage` has no Latin-name block.
- [x] SC18 Every text field and every radio is `required`; the accommodation group's description is «Выберите хотя бы один вариант».

---

## Change 2026-12-25 (2): waitlist confirmation email

A BirdID application sent while registration is closed gets its own confirmation text: the
applicant is on the waitlist and hears from us when the next intake opens, not "within 24 hours".

- `contact-confirmation` takes two optional data keys: `body` replaces the main sentence and `note`
  replaces the footer, in both the HTML and the text part. Without them the email is unchanged, so
  every other request type keeps its current text.
- The route passes them only for `BIRDID` with registration closed:
  - `body`: «Спасибо, что заполнили анкету! Когда откроется набор на следующий поток BirdID, мы с вами свяжемся по этой почте.»
  - `note`: «Если появятся вопросы — напишите нам: birdwatching@mail.ru» (instead of «Если мы не связались…», which doesn't fit a waitlist).
- Draft copy, to be approved.

- [ ] SC19 BirdID with registration closed → the confirmation email's HTML and text contain the waitlist sentence and note, and neither «в течение 24 часов» nor «Если мы не связались».
