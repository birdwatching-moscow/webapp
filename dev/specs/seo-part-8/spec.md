# Spec: share previews (Open Graph) and canonical URLs

## Problem

1. **No link previews.** No page sets Open Graph tags, and there is no `metadataBase`. A link shared in Telegram, VK or WhatsApp shows bare text, with no photo and no proper title.
2. **No canonical URLs.** A URL with tracking parameters (`/walks?utm_source=tg`) counts as a separate page, so search engines (Yandex especially) may index duplicates or split ranking between them.

## Goal

Every indexed public page gets:
- a canonical URL with no query string;
- Open Graph tags (title, description, URL, image).

Walk and expedition pages use their own cover photo as the share image. Every other page uses one default share image.

## Scope

### Site URL

- The root layout sets `metadataBase` from `env.APP_URL` (`lib/env.ts`): `https://birdwatching.moscow` in production and the staging or local URL elsewhere. Relative canonical and image paths resolve against it.
- The root layout also sets a default `openGraph`: site name, the site title and description, the default image and `locale: 'ru_RU'`. Pages that don't build their own metadata (profile, login, checkout) inherit it. These pages are not indexed, but a shared link to them still shows a branded preview instead of nothing.

### Metadata helper

New `utils/buildPageMetadata.ts`, a pure function:

```ts
buildPageMetadata({ title, description, path, image? }): Metadata
```

It returns:
- `title` and `description` as given;
- `alternates.canonical: path`;
- `openGraph`: `type: 'website'`, `locale: 'ru_RU'`, `siteName: 'Birdwatching Moscow'`, the same `title` and `description`, `url: path`, and `images: [image ?? DEFAULT_SHARE_IMAGE]`;
- `twitter.card: 'summary_large_image'`, so X/Twitter shows a large image instead of a thumbnail.

`openGraph` merges shallowly in Next.js: a page that sets it replaces the layout's whole object. That's why the helper always returns the complete object, never a partial one.

### Default share image

- `public/og/default.jpg`: 1200×630, JPEG, under 300 KB. It's cut once with `sharp` from `public/images/home-walks.jpg` (a group of birders with binoculars in tall grass), centre crop.
- Alt: «Участники прогулки наблюдают за птицами в бинокли».
- Declared with `width: 1200` and `height: 630`.

### Pages

**Static indexed pages.** These 15 pages switch from `{ title, description }` to `buildPageMetadata(...)`:

| Page | Canonical path |
|---|---|
| home | `/` |
| walks | `/walks` |
| expeditions | `/expeditions` |
| birdid | `/birdid` |
| about | `/about` |
| faq | `/faq` |
| private | `/private` |
| privateParks | `/private-parks` |
| privateConsultations | `/private-consultations` |
| privateLectures | `/private-lectures` |
| certificates | `/certificates` |
| book | `/book` |
| media | `/media` |
| partners | `/partners` |
| oferta | `/oferta` |

The paths are kept in one map, `PAGE_PATHS` in `lib/seo/`, next to `PAGE_TITLES` and `PAGE_DESCRIPTIONS`.

**Walk page** (`/walks/[slug]`):
- canonical `/walks/<slug>`;
- `og:image` is the walk's `coverPhotoUrl`, an absolute S3 URL;
- `og:image:alt` is `coverAlt(...)`: «Что на фото», or the title as fallback;
- no width or height, because cover sizes vary.

The SEO query also selects `slug`, `coverPhotoUrl` and `coverPhotoAlt`.

**Expedition page** (`/expeditions/[slug]`): the same, via `getExpeditionSeo`, which also selects `coverPhotoUrl` and `coverPhotoAlt`.

**Event not found** (inactive or unknown slug): no change. The fallback title only, with no canonical and no page-specific `openGraph`.

### Out of scope

- JSON-LD structured data (item 3) and sitemap `updatedAt` (item 4).
- Images generated per page (`opengraph-image.tsx`).
- `og:type: 'event'`, which isn't a standard OG type; events stay `website`.
- Profile, login, checkout and other non-indexed pages: they get no canonical and no page-specific OG.

## Edge cases

- **The page URL has a query string:** the canonical is still the bare path, because it comes from a fixed path and not from the request.
- **A walk cover has an empty «Что на фото»:** `og:image:alt` falls back to the walk title.
- **The event slug contains Cyrillic or other non-ASCII characters** (old data): the canonical uses the slug exactly as stored. Next.js URL-encodes it when it resolves against `metadataBase`.
- **On staging, `APP_URL` is the staging host:** canonical and `og:url` point to staging. That's harmless, because staging is `Disallow: /` in robots.txt.
- **`APP_URL` has a trailing slash:** `new URL()` handles it, so the canonical has no double slash.

## Error cases

- **`APP_URL` is not a valid URL:** `new URL()` throws when the layout module loads, and the app fails at startup instead of serving broken tags. `env.APP_URL` already defaults to `http://localhost:3000`.
- **The cover URL is empty** (a draft can't be ACTIVE without a cover, but just in case): the default share image is used.

## Success criteria

1. `buildPageMetadata({ title, description, path: '/faq' })` returns `alternates.canonical === '/faq'` and an `openGraph` with `title`, `description`, `url: '/faq'`, `siteName: 'Birdwatching Moscow'`, `locale: 'ru_RU'`, `type: 'website'` and `images[0].url === '/og/default.jpg'` at 1200×630 with the approved alt.
2. With `image: { url, alt }`, `openGraph.images[0]` equals that image and the default isn't used.
3. With `image.url === ''`, the default image is used.
4. `twitter.card === 'summary_large_image'`.
5. Each of the 15 static pages exports metadata whose `alternates.canonical` equals its path in the table above and whose `openGraph.title` equals its `PAGE_TITLES` value. One `it.each` covers this.
6. The walk page's `generateMetadata` for an active walk returns canonical `/walks/<slug>`, `og:image` = `coverPhotoUrl` and `og:image:alt` = `coverPhotoAlt`. With `coverPhotoAlt` null, the alt is the title.
7. The same as criterion 6 for the expedition page.
8. For an unknown slug, both event pages return metadata with no `alternates` and no `openGraph`.
9. The root layout's `metadata.metadataBase` is a `URL` built from `env.APP_URL`. It has a default `openGraph` with the default image.
10. `public/og/default.jpg` exists, is 1200×630 and is under 300 KB. The test reads it with `sharp`.
11. `pnpm test:run`, `pnpm typecheck` and `pnpm lint` pass with no new warnings.
