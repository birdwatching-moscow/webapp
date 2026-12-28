// Which app/(site) pages the E2E suite covers, and how (e2e-p2). __tests__/e2e/publicPages.test.ts fails
// when a page exists that is in none of these lists, so a new public page cannot be forgotten.
// Pure data: the smoke project (also run on staging) imports it.

/** Public pages whose h1 does not depend on data: smoke-tested locally and on staging. */
export const STATIC_PUBLIC_PAGES: readonly { path: string; heading: string }[] = [
  { path: '/', heading: 'Бёрдвотчинг в Москве — помогаем природе через образование людей' },
  { path: '/walks', heading: 'Прогулки за птицами в Москве' },
  { path: '/expeditions', heading: 'Экспедиции за птицами по России и миру' },
  { path: '/about', heading: 'О проекте: бёрдвотчинг в Москве' },
  { path: '/faq', heading: 'Вопросы и ответы о бёрдвотчинге' },
  { path: '/certificates', heading: 'Подарочный сертификат на бёрдвотчинг' },
  { path: '/media', heading: 'СМИ и материалы о бердвотчинге' },
  { path: '/partners', heading: 'Друзья и партнёры проекта' },
  { path: '/oferta', heading: 'Публичная оферта' },
  { path: '/private', heading: 'Частные прогулки и лекции о птицах' },
  { path: '/private-parks', heading: 'Прогулки с гидом в парках Москвы' },
  { path: '/private-lectures', heading: 'Лекции о птицах и бёрдвотчинге' },
  { path: '/private-consultations', heading: 'Консультации орнитологов' },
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
