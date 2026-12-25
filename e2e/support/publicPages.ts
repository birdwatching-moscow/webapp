// Which app/(site) pages the E2E suite covers, and how (e2e-p2). __tests__/e2e/publicPages.test.ts fails
// when a page exists that is in none of these lists, so a new public page cannot be forgotten.
// Pure data: the smoke project (also run on staging) imports it.

/** Public pages whose h1 does not depend on data: smoke-tested locally and on staging. */
export const STATIC_PUBLIC_PAGES: readonly { path: string; heading: string }[] = [
  { path: '/', heading: 'Помогаем природе через образование людей' },
  { path: '/walks', heading: 'Прогулки по Москве' },
  { path: '/expeditions', heading: 'Экспедиции' },
  { path: '/about', heading: 'О проекте' },
  { path: '/faq', heading: 'FAQ' },
  { path: '/certificates', heading: 'Подарочные сертификаты' },
  { path: '/media', heading: 'СМИ и материалы о бердвотчинге' },
  { path: '/partners', heading: 'Друзья и партнёры проекта' },
  { path: '/oferta', heading: 'Политика в отношении обработки персональных данных' },
  { path: '/private', heading: 'Частные события' },
  { path: '/private-parks', heading: 'Парки Москвы и окрестностей' },
  { path: '/private-lectures', heading: 'Лекции' },
  { path: '/private-consultations', heading: 'Персональные консультации' },
  { path: '/book', heading: 'Книга «В том дереве слева»' },
]

/** Pages that need seeded data: covered locally by e2e/tests/pages and e2e/tests/mobile. */
export const DETAIL_PAGES: readonly string[] = ['/walks/[slug]', '/expeditions/[slug]', '/birdid']

/** Pages that are not public, or not pages a visitor browses to. Auth pages are covered by the auth project. */
export const NON_PUBLIC_ROUTES: readonly { route: string; reason: string }[] = [
  { route: '/profile', reason: 'needs a login; covered by the purchase and auth projects' },
  { route: '/checkout/return', reason: 'reached only after a payment; covered by the purchase project' },
  { route: '/dev/robokassa/[invId]', reason: 'stub payment page shown in the checkout iframe, only with ROBOKASSA_MODE=stub; covered by smoke and purchase' },
]

/** Old addresses kept as permanent redirects in next.config.ts. */
export const LEGACY_REDIRECTS: readonly { from: string; to: string }[] = [
  { from: '/private-walks', to: '/private-parks' },
  { from: '/private-events', to: '/private' },
]
