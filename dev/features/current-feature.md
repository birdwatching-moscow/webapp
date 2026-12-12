# Current Feature

## Status

Part A in progress — spec approved at Gate 1 (2026-12-12); failing tests committed, implementation next

## Goals

- Admin navigation gives instant feedback: neutral `loading.tsx` skeleton in `app/admin/` and each list section; list tables stream in their own keyed `<Suspense>` with a table skeleton (part A: walks, expeditions, requests)
- Shared `parsePage` (no `NaN`, clamps to the last page) and `AdminPagination` replace the duplicated pagination code (part A)
- Users and purchase history are paginated (25 / 20 per page) instead of loading up to 200 / all rows (part B)
- Index migration for list queries and requests list loads only needed fields (part C)

## Notes

- **Spec:** `dev/specs/admin-list-loading/spec.md` — criteria C1–C24, Decisions and the A/B/C delivery table
- Three PRs into `staging`: `admin-list-loading-a` → `-b` → `-c`; each starts with a failing-tests commit
- Open before part C: keep or drop the 200-char request message preview (Decision 6)
- `error.tsx` uses Next 16.4 `retry()`, not `reset()`
