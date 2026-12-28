// Written by e2e/tests/auth.setup.ts (local target only). Paths are relative to the repo root, where Playwright runs.
export const USER_STATE = 'e2e/.auth/user.json'
export const USER2_STATE = 'e2e/.auth/user2.json'
export const ADMIN_STATE = 'e2e/.auth/admin.json'
export const SUPERADMIN_STATE = 'e2e/.auth/superadmin.json'

/** A context with no cookies. Use with test.use() rather than browser.newContext(), which loses baseURL. */
export const GUEST_STATE = { cookies: [], origins: [] }
