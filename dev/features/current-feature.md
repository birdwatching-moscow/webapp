# Current Feature

Robokassa payment: PR 2 `robokassa-switch` (spec: `dev/specs/robokassa-payment/spec.md`)

## Status

In progress

## Goals

- Checkout returns signed `Robokassa.StartPayment` params; the modal opens the Robokassa iframe and polls the order
- ResultURL route `/api/payments/robokassa/result` settles paid orders through `applyPaymentResult` (lookup by `paymentInvId`)
- Reconciliation asks OpStateExt (live mode only); canceled or unknown invoices fail the order
- Stub mode: `/dev/robokassa/<invId>` in the iframe, with dev pay/cancel routes
- The old provider removed: code, env, tests, CI, E2E, admin copy; drop-column migration
- Success criteria SC11–SC47, SC49–SC50

## Notes

- No Robokassa account yet: everything is tested against documented formulas, not a cabinet.
- Developer docs follow in PR 3 (`robokassa-docs`); the old-provider guard (SC45) excludes them until then.
