-- AlterTable: first recorded source of the buyer (order-source-tracking). Nullable, no backfill.
ALTER TABLE "Order" ADD COLUMN "source" VARCHAR(40),
ADD COLUMN "medium" VARCHAR(40),
ADD COLUMN "campaign" VARCHAR(60),
ADD COLUMN "referrerHost" VARCHAR(100);
