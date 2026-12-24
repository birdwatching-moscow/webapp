# Current Feature

Robokassa payment: PR 1 `robokassa-core` (spec: `dev/specs/robokassa-payment/spec.md`)

## Status

In progress

## Goals

- Additive migration: `Order.paymentInvId` (BigInt, unique, autoincrement) and `Order.robokassaOpKey`
- `ROBOKASSA_*` env vars beside the YooKassa ones; stub refused when `APP_ENV=production`
- Pure modules in `lib/payments/robokassa/`: signature, start-payment params, receipt, description, IP allowlist, OpStateExt client, stub callback
- `parseOutSum` and `formatOutSum6` in `lib/payments/money.ts`
- No behaviour change: checkout, webhook and reconciliation still use YooKassa until PR 2
- Success criteria SC1–SC10, SC2b, SC33

## Notes

- No Robokassa account yet: everything is tested against documented formulas, not a cabinet.
