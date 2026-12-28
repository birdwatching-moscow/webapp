# Spec: cover photo alt text

## Problem

Walk and expedition covers use the event title as their `alt` (for example «Утренний бёрдвотчинг в Покровском-Стрешнево»). The title says nothing about what the photo shows, which helps neither screen-reader users nor image search. The admin has no field for describing the photo.

## Goal

Add a «Что на фото» field (`coverPhotoAlt`) for walk and expedition covers. Admins fill it in like the photo credit. Every public place that shows the cover uses it as `alt`, falling back to the title when it is empty.

## Scope

### Data model

- `Walk.coverPhotoAlt String? @db.VarChar(300)`
- `Expedition.coverPhotoAlt String? @db.VarChar(300)`
- One migration that adds both nullable columns, with no backfill. Existing rows stay `NULL` and fall back to the title (see below).

### Admin

- **Walk forms** (`WalkSectionCover`, used by `WalkNewForm` and `WalkEditForm`): add a labelled text input «Что на фото» with the placeholder «Например: Зимородок сидит на ветке над водой». Place it next to «Подпись к фото».
- **Expedition forms** (`ExpeditionNewForm`, `ExpeditionEditForm`): add the same input next to the cover credit.
- **Required in the same cases as the cover credit:**
  - In the edit form while the event is ACTIVE (`requireAll`), the label gets the required marker and the input gets `required`.
  - `getPublishErrors` adds «Что на фото» when the field is empty after trimming. This blocks saving an ACTIVE event, and the «Опубликовать» button stays disabled for a DRAFT.
  - In the new forms (which create drafts) the field is optional.
- **Server actions** (`app/admin/walks/_actions.ts`, `app/admin/expeditions/_actions.ts`):
  - Create and update accept `coverPhotoAlt?: string | null`, trim it, and store `''` as `null`.
  - Values over 300 characters are rejected with the action's existing validation error shape.
- **Duplicate** (copy event) carries `coverPhotoAlt` over to the copy.
- **Admin guide** (`lib/admin/manualContent.ts`): one line explaining the field. It should describe what is in the photo in 5–15 words, without starting with «Фото…».

### Public site

A new helper, `coverAlt({ coverPhotoAlt, title })` in `utils/`, returns the trimmed `coverPhotoAlt` if it is non-empty, otherwise `title`.

It is used in:

| Component | Currently |
|---|---|
| `components/walk/WalkHero.tsx` (both cover branches) | `alt={title}` |
| `components/expedition/ExpeditionHero.tsx` | `alt={title}` |
| `components/expedition/ExpeditionProgramme.tsx` | `alt={title}` |
| `components/ExpeditionCard/ExpeditionCard.tsx` | `imageAlt={expedition.title}` |
| `components/profile/FutureWalkCard.tsx` | `alt={walk.title}` |

The placeholder image (shown when there's no cover, or when it fails to load) keeps `alt=""`, as decided in PR #250.

The Prisma `select` calls feeding these components (`lib/walks.ts`, `lib/expeditions.ts`, `app/(site)/walks/[slug]/page.tsx`, `app/(site)/expeditions/[slug]/page.tsx`, and the profile query for `FutureWalkCard`) add `coverPhotoAlt: true`.

### Out of scope

- Alt text for gallery photos (expeditions use «Вид птицы» since PR #255) and for expedition day photos.
- Alt text on Open Graph images.
- Backfilling existing rows. The title fallback covers them, and admins fill the field in the next time they save an ACTIVE event.
- Walks export (`app/api/admin/walks/export`). It doesn't change.

## Edge cases

| Case | Expected |
|---|---|
| `coverPhotoAlt` is `NULL` (existing rows) | `alt` = title |
| `coverPhotoAlt` is `'   '` | Treated as empty: `alt` = title, and the publish check reports «Что на фото» |
| `coverPhotoAlt` has spaces around the text | Stored and shown trimmed |
| Cover URL fails to load | Placeholder gets `alt=""` (unchanged) |
| No cover URL (walk hero placeholder branch) | `alt=""` (unchanged) |
| ACTIVE event saved without «Что на фото» | Save blocked client-side and the error list includes «Что на фото» |
| DRAFT without «Что на фото» | Saving as draft works, and «Опубликовать» is disabled with the field listed |
| Event duplicated | The copy has the same `coverPhotoAlt` |

## Error cases

- A value over 300 characters is rejected by the server action with the existing validation error, and nothing is written.
- The input has `maxLength={300}`, so the browser stops longer input.

## Success criteria

1. `prisma/schema.prisma` has `coverPhotoAlt String? @db.VarChar(300)` on `Walk` and `Expedition`. A migration adds both columns, and `pnpm exec prisma migrate diff` against the schema shows no drift.
2. `coverAlt` returns the trimmed alt when it is non-empty, and the title for `null`, `undefined`, `''` and whitespace (unit test).
3. Each of the 5 components above renders the cover `<img>` with `alt` equal to `coverPhotoAlt` when it is set, and equal to the title when it is `null` (component tests).
4. The `WalkHero` and `ImageWithFallback` placeholder paths still render `alt=""` (existing tests stay green).
5. In `WalkEditForm` and `ExpeditionEditForm` with an ACTIVE event, the «Что на фото» input is `required` and its label has the required class (component tests).
6. With «Что на фото» empty, `getPublishErrors` includes «Что на фото» for both edit forms: the ACTIVE save is blocked and the DRAFT publish button is disabled (component tests).
7. Walk and expedition create and update actions store the trimmed value, store `null` for `''`, and reject over 300 characters without a DB write (action tests with a mocked Prisma).
8. The walk and expedition duplicate actions pass `coverPhotoAlt` to `create` (action tests).
9. The admin guide contains a line about «Что на фото» (`manual-site-guide.test.ts`).
10. `pnpm test:run`, `pnpm typecheck` and `pnpm lint` pass.
