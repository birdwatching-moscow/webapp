# Current Feature

Robokassa payment: PR 4, manual verification (spec: `dev/specs/robokassa-payment/spec.md`)

## Status

On hold: waiting for the Robokassa account

## Goals

- Robokassa cabinet set up following `DEPLOY.md` «Robokassa cabinet» (URLs, POST, hash algorithm)
- Staging `.env.production` set to `ROBOKASSA_MODE=test` with the cabinet's test passwords
- Staging nginx: `/api/payments/robokassa/result` exempt from basic auth
- The spec's «Manual verification» list checked with a test payment; findings fixed in small PRs

## Notes

- Done: PR 1 #239 (core), PR 2 #240 (switch), PR 3 #242 (docs); deploy fail-fast #241. Staging runs in `stub` mode.
- #241 must reach `main` no later than the Robokassa code (otherwise the prod deploy breaks on deleted routes).
- Manual, outside the code: rename the BetterStack IP alert (`robokassa result from non-allowlisted IP`), SC49 migration check on a staging DB copy, team copies of both server env files.
