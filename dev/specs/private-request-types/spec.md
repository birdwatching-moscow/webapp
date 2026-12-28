# Spec: Private Request Types (walk / consultation / lecture)

**Goal:** Admins can tell private requests apart and filter by kind. Today every private request
(walk, consultation, lecture) is stored as `PRIVATE_EVENT`. The consultations page even shows the
walk form's hints. Split the type into three and make the admin filter show them as one group.

---

## Story

As an admin, I want private requests split into walks, consultations and lectures, and I want to
filter by one kind or by all private requests at once, so that each request goes to the right person
without opening it.

---

## What to build

### 1. Data model

`RequestType` becomes:
`EXPEDITION | CERTIFICATE | QUESTION | PRIVATE_WALK | PRIVATE_CONSULTATION | PRIVATE_LECTURE`

Migration `…_split_private_request_types` (hand-written SQL, no data loss):

```sql
ALTER TYPE "RequestType" RENAME VALUE 'PRIVATE_EVENT' TO 'PRIVATE_WALK';
ALTER TYPE "RequestType" ADD VALUE 'PRIVATE_CONSULTATION';
ALTER TYPE "RequestType" ADD VALUE 'PRIVATE_LECTURE';
```

**Existing `PRIVATE_EVENT` rows become `PRIVATE_WALK`.** Nobody recorded which of them were lectures
or consultations. Admins can see the real kind in the message text.

`lib/enums.ts` mirrors the new enum.

### 2. Public forms

| Page | Form type sent | Form texts |
|---|---|---|
| `/private-parks` (`PrivatePricing`) | `PRIVATE_WALK` | the current `PRIVATE_EVENT` texts |
| `/private-consultations` | `PRIVATE_CONSULTATION` | **new** consultation texts (see below) |
| `/private-lectures` | `PRIVATE_LECTURE` | the current `PRIVATE_LECTURE` texts |

- Remove the `PRIVATE_LECTURE → PRIVATE_EVENT` alias. `ContactFormType` becomes the same as `ContactRequestType`.
- `PrivateRequestButton.formType` becomes **required** (no default), so a new page can't fall back
  to the walk form without anyone noticing.
- Walk form title: `Заявка на частное событие` → `Заявка на частную прогулку`.
- Consultation form (draft copy, to be approved):
  - title: `Заявка на консультацию`
  - hints: `тему или задачу, с которой нужна помощь,` / `сроки, к которым нужен результат,` / `удобный формат: онлайн или встреча.`
  - success: `Спасибо, что написали. Обычно мы отвечаем в течение дня, чтобы обсудить задачу и формат консультации.`
- `lib/validation/requests.ts`: the union accepts the three new types (same rules as the old
  `PRIVATE_EVENT`: message required, no `expeditionId`). `PRIVATE_EVENT` is rejected with 400.
- Subject of the email to the team: `Заявка на частную прогулку` / `…на консультацию` / `…на лекцию`.

### 3. Admin `/admin/requests`

**Labels.** Keep them in one place (`_constants.ts`). The table, modal, filter and Excel export all use it:

| Type | Full label (`TYPE_LABELS`): modal title, filter trigger, Excel | Short label: filter child, table main text |
|---|---|---|
| PRIVATE_WALK | Частная прогулка | Прогулка |
| PRIVATE_CONSULTATION | Частная консультация | Консультация |
| PRIVATE_LECTURE | Частная лекция | Лекция |

**Table, "Тип" column.** Private rows show the kind as the main text and a muted line `Частная
заявка` under it. This uses the same hint style already used for an expedition's title. Other rows
stay as they are.

**Type filter dropdown, grouped:**

```
[ Выбрать все ]
──────────────
☐ Экспедиция
☐ Сертификат
☐ Вопрос
☑ Частные            ← group checkbox
    ☑ Прогулка
    ☐ Консультация   (indented)
    ☐ Лекция
```

- Clicking the group checkbox selects all three private kinds when not all are selected. When all
  three are selected, it clears them.
- The group checkbox is `checked` when all 3 are selected and `indeterminate` (shown as mixed) when 1–2 are.
- Trigger text: none → `Все типы`; exactly one → that option's label (`Прогулка` shows as
  `Частная прогулка`); exactly the 3 private kinds → `Частные`; anything else → `N выбрано`.
- The URL format stays the same: `?type=PRIVATE_WALK&type=PRIVATE_LECTURE`. Unknown values (including an
  old `PRIVATE_EVENT` bookmark) are dropped, as they are now.

**Excel export.** The export now applies the type filter. *Pre-existing bug:* it ignores `type=`
because it has its own copy of the `where` builder. Make it reuse `buildRequestsWhere` from
`app/admin/requests/_params.ts` and use the shared labels.

**Manual** (`lib/admin/manualContent.ts`, requests section): replace «частные мероприятия» with
«частные прогулки, консультации и лекции». Add: «В фильтре «Тип» галочка «Частные» выбирает все три
вида сразу.»

### Pure helpers (put in `app/admin/requests/_typeFilter.ts` so they can be tested)

- `privateGroupState(types): 'all' | 'some' | 'none'`
- `togglePrivateGroup(types): RequestType[]`: keeps non-private selections untouched
- `typeFilterLabel(types): string`: the trigger text rules above

---

## Edge cases

- Old bookmark `?type=PRIVATE_EVENT` → filter ignored, all requests shown (no crash).
- `?type=PRIVATE_EVENT` sent to `POST /api/requests` (an old open tab after deploy) → 400. The form
  shows its normal server error. That's acceptable: the deploy window is short.
- Group toggle while Экспедиция is selected → Экспедиция stays selected.
- «Выбрать все» selects all 6 types; the group checkbox shows as checked.
- The status picker for private types is unchanged (no waitlist; that's only for expeditions).

## Error cases

- Request body `{ type: 'PRIVATE_CONSULTATION', expeditionId: '<uuid>' }` → 400.
- Request body `{ type: 'PRIVATE_LECTURE', message: '' }` → 400.

---

## Success criteria

- [x] SC1 `POST /api/requests` with each of `PRIVATE_WALK`, `PRIVATE_CONSULTATION`, `PRIVATE_LECTURE` → 201, row created with that type, `expeditionId` null.
- [x] SC2 `POST /api/requests` with `type: 'PRIVATE_EVENT'` → 400.
- [x] SC3 Private types with empty message, or with `expeditionId`, → 400.
- [x] SC4 Team email subject matches the type (`Заявка на частную прогулку` / `…консультацию` / `…лекцию`).
- [x] SC5 `ContactModal` with `PRIVATE_CONSULTATION` shows `Заявка на консультацию` and submits `type: 'PRIVATE_CONSULTATION'`; `PRIVATE_LECTURE` submits `type: 'PRIVATE_LECTURE'`; `PRIVATE_WALK` submits `type: 'PRIVATE_WALK'`.
- [x] SC6 The consultations page button opens the form with `data-type="PRIVATE_CONSULTATION"`; the parks pricing button opens it with `PRIVATE_WALK`.
- [x] SC7 `parseRequestsParams` keeps the 3 new types and drops `PRIVATE_EVENT`.
- [x] SC8 `privateGroupState`: `[]`→none, `[PRIVATE_WALK]`→some, all three→all.
- [x] SC9 `togglePrivateGroup`: from none/some → adds the missing private kinds; from all → removes them; non-private selections are kept.
- [x] SC10 `typeFilterLabel`: `[]`→`Все типы`; `[PRIVATE_LECTURE]`→`Частная лекция`; 3 private→`Частные`; `[EXPEDITION, PRIVATE_WALK]`→`2 выбрано`.
- [x] SC11 The filter dropdown renders a `Частные` checkbox with 3 indented children; clicking it checks all three; with one child checked it is `indeterminate`.
- [x] SC12 The table row for a `PRIVATE_CONSULTATION` request shows `Консультация` and the hint `Частная заявка`.
- [x] SC13 Export route with `?type=PRIVATE_LECTURE` passes `type: { in: ['PRIVATE_LECTURE'] }` to Prisma (today it ignores the type filter).
- [x] SC14 Migration SQL renames `PRIVATE_EVENT`→`PRIVATE_WALK` and adds the two values; `pnpm typecheck` passes with no reference to `PRIVATE_EVENT` left in `app/`, `components/`, `lib/`.
- [x] SC15 `pnpm test:run`, `pnpm lint`, `pnpm typecheck` pass.
