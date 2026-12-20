// Registry of all axe scan keys used in e2e/tests/a11y/ (e2e-p4-a11y).
// Guard: __tests__/e2e/a11yScans.test.ts and __tests__/e2e/publicPages.test.ts fail when a
// static public page or detail page is missing a scan here.

export interface ScanSpec {
  key: string
  path: string
  /** Optional description of the page state when scanned, e.g. 'with-ticket-chosen'. */
  state?: string
}

export const A11Y_SCANS: ScanSpec[] = [
  // ── Static public pages (all 14 from STATIC_PUBLIC_PAGES) ────────────────
  { key: 'home', path: '/' },
  { key: 'walks', path: '/walks' },
  { key: 'expeditions', path: '/expeditions' },
  { key: 'about', path: '/about' },
  { key: 'faq', path: '/faq' },
  { key: 'certificates', path: '/certificates' },
  { key: 'media', path: '/media' },
  { key: 'partners', path: '/partners' },
  { key: 'oferta', path: '/oferta' },
  { key: 'private', path: '/private' },
  { key: 'private-parks', path: '/private-parks' },
  { key: 'private-lectures', path: '/private-lectures' },
  { key: 'private-consultations', path: '/private-consultations' },
  { key: 'book', path: '/book' },

  // ── Detail pages (seeded data) ───────────────────────────────────────────
  { key: 'walk:buy-walk', path: '/walks/e2e-buy-walk' },
  { key: 'walk:sold-out-walk', path: '/walks/e2e-sold-out-walk' },
  { key: 'expedition', path: '/expeditions/e2e-expedition' },
  { key: 'birdid', path: '/birdid' },

  // ── Mobile scans (360 px viewport, same path as desktop) ─────────────────
  { key: 'home:mobile', path: '/', state: 'Galaxy S8' },
  { key: 'walk:buy-walk:mobile', path: '/walks/e2e-buy-walk', state: 'Galaxy S8' },
  { key: 'private-consultations:mobile', path: '/private-consultations', state: 'Galaxy S8' },

  // ── Auth pages ────────────────────────────────────────────────────────────
  { key: 'login', path: '/login', state: 'email-step' },
  { key: 'login:code-step', path: '/login', state: 'code-step' },
  { key: 'login:invalid-email', path: '/login', state: 'with-email-error' },
  { key: 'register', path: '/register', state: 'name-step' },
  { key: 'register:code-step', path: '/register', state: 'code-step' },

  // ── Dialogs and forms ─────────────────────────────────────────────────────
  { key: 'walk:checkout-form', path: '/walks/e2e-buy-walk', state: 'ticket-chosen' },
  { key: 'walk:checkout-modal', path: '/walks/e2e-buy-walk', state: 'checkout-modal-open' },
  { key: 'private-consultations:contact-modal', path: '/private-consultations', state: 'contact-modal-open' },
  { key: 'expedition:waiting-list', path: '/expeditions/e2e-expedition', state: 'waiting-list-visible' },
  { key: 'home:cookie-banner', path: '/', state: 'cookie-banner-visible' },
  { key: 'admin:faq:confirm-delete', path: '/admin/faq', state: 'confirm-delete-open' },

  // ── Admin list pages ──────────────────────────────────────────────────────
  { key: 'admin:walks', path: '/admin/walks' },
  { key: 'admin:orders', path: '/admin/orders' },
  { key: 'admin:users', path: '/admin/users?q=e2e-buyer@example.test', state: 'one seeded USER row' },
  { key: 'admin:requests', path: '/admin/requests' },
  { key: 'admin:expeditions', path: '/admin/expeditions' },
  { key: 'admin:faq', path: '/admin/faq' },
  { key: 'admin:team', path: '/admin/team' },
  { key: 'admin:alerts', path: '/admin/alerts' },

  // ── Admin new-item forms ──────────────────────────────────────────────────
  { key: 'admin:walks:new', path: '/admin/walks/new' },
  { key: 'admin:expeditions:new', path: '/admin/expeditions/new' },
  { key: 'admin:faq:new', path: '/admin/faq/new' },
  { key: 'admin:team:new', path: '/admin/team/new' },

  // ── Admin edit forms (seeded rows, first tab; ids from seedData.ts) ─────────
  // BUY_WALK id = e2e00000-0000-4000-8000-000000000101
  { key: 'admin:walks:edit', path: '/admin/walks/e2e00000-0000-4000-8000-000000000101', state: 'first-tab' },
  // E2E_EXPEDITION id = e2e00000-0000-4000-8000-000000000401
  { key: 'admin:expeditions:edit', path: '/admin/expeditions/e2e00000-0000-4000-8000-000000000401', state: 'first-tab' },
]
