# Current Feature

## Status

Not started — waiting for the spec (Gate 1)

## Goals

- Every unhandled server error in any route, server action or page reaches the logs at error level (alert email + BetterStack) via `onRequestError` in `instrumentation.ts` — closes the silent failures in sign-in code check, check-email, set-initial-password, checkout order creation and the order status route
- Email sending failures (login codes, tickets) are logged to BetterStack without going through `alertSink`, plus a BetterStack «Email sending failed» log alert, an entry on `/admin/alerts` and in `dev/infrastructure.md`
- No secrets, addresses, codes, headers or request bodies in any log record

## Notes

- **Read first:** `dev/specs/alert-coverage-gaps/handoff.md` — verified gaps with file paths, design constraints (no alert loops, stable messages for de-duplication, privacy), process and gotchas
- Full SDD: BA agent writes `dev/specs/alert-coverage-gaps/spec.md` → human approval → failing tests committed first → implementation
- Out of scope here (separate specs later): browser error reporting on login/checkout, reconciliation of stuck payments
- Branch: created by the human from `staging` after PR #153 is merged; PR into `staging`
