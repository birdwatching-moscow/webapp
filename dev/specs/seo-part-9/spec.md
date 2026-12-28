# Spec: structured data (JSON-LD) and sitemap last-modified dates

## Problem

1. **No structured data.** Search engines only see text, so they don't know that a walk is an event with a date, a place and a price. Walks can't get Google's event rich result, and the site has no machine-readable organization info (name, logo, contacts).
2. **The sitemap reports when an event was first published, not when it last changed.** `lastModified` is `publishedAt`. Editing an ACTIVE walk (new date, new description) doesn't change it, so search engines have no signal to re-crawl the page.

## Goal

- Walk and expedition pages carry `Event` JSON-LD.
- `/faq` carries `FAQPage` JSON-LD.
- The home page carries `Organization` JSON-LD.
- The sitemap's `lastModified` for events is `updatedAt`.

## Scope

### Rendering

- New Server Component `components/JsonLd/JsonLd.tsx`: `<JsonLd data={…} />` renders `<script type="application/ld+json">`. It follows the Next.js guide: a native `<script>`, not `next/script`, with `JSON.stringify(data)` and every `<` replaced by `<`. The replacement keeps admin-entered text from closing the script tag.
- The JSON-LD data is built by pure functions in `lib/seo/structuredData.ts`, which the tests check without rendering a page.
- All URLs in JSON-LD are absolute (`env.APP_URL` + path), because `metadataBase` doesn't apply inside JSON-LD.
- No new dependency. The minimal types are written by hand, without `schema-dts`.

### Walk page: `Event`

`buildWalkEventJsonLd(walk, url)`:

| Field | Value |
|---|---|
| `@type` | `Event` |
| `name` | walk title |
| `description` | the page's meta description (the same text `generateMetadata` builds) |
| `startDate` / `endDate` | ISO 8601 with the Moscow offset (`2027-04-12T08:00:00+03:00`); `endDate` only when `endsAt` is set |
| `eventStatus` | `https://schema.org/EventScheduled` |
| `eventAttendanceMode` | `https://schema.org/OfflineEventAttendanceMode` |
| `location` | `Place` with `name: 'Москва'` and `address` = `PostalAddress { addressLocality: 'Москва', addressCountry: 'RU' }`. The «Локация» admin field is removed (see «Admin» below), so walks have no place of their own |
| `image` | `[coverPhotoUrl]` |
| `organizer` | `Organization { name: 'Birdwatching Moscow', url: <site URL> }` |
| `offers` | one `Offer` per ticket type, or a single `Offer` from `priceKopecks` when the walk has no ticket types. Each has `name` (ticket type name), `price` in rubles as a string (`'1500'`, kopecks / 100 with no trailing `.00`), `priceCurrency: 'RUB'`, `url` = page URL, and `availability` = `https://schema.org/SoldOut` when the walk or that ticket type is sold out (the same rule as the page), otherwise `https://schema.org/InStock` |


### Expedition page: `Event`

`buildExpeditionEventJsonLd(expedition, url)`: the same shape, with these differences:
- **`location`:** expeditions have no place field. It's a `Place` with `name` = the expedition title and no address. This is valid schema.org, but Google won't show the event rich result without an address (see Open question).
- **`offers`:** one `Offer` per ticket type **that has a price**. Ticket types with `priceKopecks = null` («цена по запросу») are skipped. With no priced ticket types, `offers` is left out.
- **`availability`:** `SoldOut` when `spotsLeft <= 0`, otherwise `InStock`.

### FAQ page: `FAQPage`

`buildFaqJsonLd(items)`: `mainEntity` is the list of published items in display order, each a `Question { name, acceptedAnswer: Answer { text } }`.
- **Answer text is plain text.** Answers are written in limited markdown, so a new `utils/markdownToPlainText.ts` turns them into plain text:
  - `[text](url)` → `text`;
  - `**`, `__`, `*` and `_` emphasis marks are dropped;
  - list markers (`- `, `* `, `1. `) are dropped;
  - line breaks stay.
- **No published items:** no JSON-LD is rendered.

Google shows FAQ rich results only for well-known government and health sites since 2023. So this markup won't add a snippet in Google; it helps other search engines and AI assistants understand the page. It's cheap, so it's included.

### Home page: `Organization`

`buildOrganizationJsonLd()`:

| Field | Value |
|---|---|
| `@type` | `Organization` |
| `name` | `Birdwatching Moscow` |
| `url` | site URL |
| `logo` | `<site URL>/favicon.svg` (180×180 SVG) |
| `email` | `CONTACT_EMAIL` (`info@birdwatching.moscow`) |
| `sameAs` | `['https://t.me/birdwatching_moscow']`, the social link in the footer, taken from one shared constant |

### Sitemap

- The walk and expedition queries select `updatedAt` instead of `publishedAt`.
- `lastModified` = `updatedAt`.
- Static routes are unchanged.

### Admin: remove «Локация» from walks

Decided at Gate 1: the field is not shown anywhere on the public site.

- `WalkSectionDateTime` loses the `location` and `onLocation` props and the «Локация» input. Its heading for walks becomes «Дата» (it was «Дата и место»). Date-only forms (expeditions, BirdID) keep «Даты».
- `WalkNewForm` and `WalkEditForm` drop the `location` state. `getPublishErrors` no longer lists «Локация», so an ACTIVE walk saves without it.
- **Server actions:**
  - `location` is removed from the walk input types;
  - `createWalk` writes `location: ''`, because the column is `NOT NULL`;
  - `updateWalk` no longer writes `location`, so existing walks keep their stored value;
  - `copyWalk` still copies the stored value.
- **No migration.** The `Walk.location` column stays.
  - Ticket and reminder emails already skip an empty location, so new walks simply have no place line. They still show «Место встречи».
  - The admin export keeps its «Локация» column, which is empty for new walks.
- **Existing tests that need edits** (Gate 1 approval needed):
  - remove the `location` key from walk-form and walk-action fixtures;
  - remove `'Локация'` from the draft-optional field list in `walk-draft-created-banner.test.tsx`;
  - change the `location: 'Парк'` expectation in `walks-actions.test.ts` to match the new create/update behaviour;
  - remove the «Локация» fill step in `e2e/tests/admin-edit/walk-publish.spec.ts`.

### Out of scope

- A «Регион» field for expeditions (see Open question).
- `BreadcrumbList`, `WebSite` and `Course` (BirdID) markup.
- `Person` markup for guides.
- `eventStatus` values other than `EventScheduled`: cancelled walks are not ACTIVE, so their pages 404.

## Edge cases

- **A walk title or description contains `</script>`:** the output contains `</script>`, and the script tag isn't closed early.
- **`priceKopecks` is 0** (a free ticket): `price: '0'`.
- **A price isn't a whole number of rubles** (for example 150050 kopecks): `price: '1500.5'`.
- **A ticket type's own `priceKopecks` is null:** the walk's price is used, the same as on the page.
- **A walk has no `endsAt`:** no `endDate`.
- **An FAQ answer is only a link:** the answer text is the link text.
- **The event isn't found:** the page 404s as today, with no JSON-LD.

## Open question (for Gate 1)

Expeditions have no field for the place, so they can't get Google's event rich result. Options:
- (a) **Recommended:** ship as specified, with the title as the place name. Add a «Регион» admin field later, which needs a migration.
- (b) Add the «Регион» field in this branch, which makes it a data-model change.

## Success criteria

1. `JsonLd` renders exactly one `<script type="application/ld+json">` whose content parses back to the given object, and a `<` in any string is written as `<`.
2. `buildWalkEventJsonLd` returns the fields in the walk table:
   - `startDate` = `2027-04-12T08:00:00+03:00` for `2027-04-12T05:00:00Z`;
   - `location.name` = `'Москва'`, with a Moscow `PostalAddress`;
   - an absolute `url` in each offer.
3. Walk offers:
   - one per ticket type, with prices in rubles (`'1500'`, `'0'`, `'1500.5'`);
   - the walk price when a ticket type's price is null;
   - a single offer when there are no ticket types;
   - `SoldOut` for a sold-out walk and for a ticket type with capacity 0.
4. Expedition offers:
   - ticket types with a null price are skipped;
   - no `offers` key when none are priced;
   - `SoldOut` when `spotsLeft` is 0;
   - `location.name` = the title.
5. `buildFaqJsonLd` maps the items in order to `Question`/`Answer`, with markdown turned into plain text (links, emphasis and list markers).
6. `markdownToPlainText` handles links, `**bold**`, `*italic*`, `_italic_`, list markers and line breaks. Plain text passes through unchanged.
7. `buildOrganizationJsonLd` returns the fields in the home-page table, with absolute `url` and `logo` built from `APP_URL`.
8. The walk, expedition, FAQ and home pages each render their JSON-LD; the FAQ page renders none when there are no published items.
9a. The walk admin forms have no «Локация» field, and the walk date section's heading is «Дата» («Даты» for date-only forms). An ACTIVE walk with no location has no «Локация» publish error. `createWalk` stores `location: ''`, and `updateWalk` doesn't write `location`.
9. The sitemap uses `updatedAt` as `lastModified` for walks and expeditions, and its queries select `updatedAt`.
10. `pnpm test:run`, `pnpm typecheck` and `pnpm lint` pass with no new warnings.
