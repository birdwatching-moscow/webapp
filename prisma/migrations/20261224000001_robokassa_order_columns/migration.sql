-- Robokassa (dev/specs/robokassa-payment/spec.md, PR 1, additive).
-- BIGSERIAL fills every existing row with a distinct value from the new sequence, so no backfill is needed.

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "paymentInvId" BIGSERIAL NOT NULL,
ADD COLUMN     "robokassaOpKey" VARCHAR(100);

-- CreateIndex
CREATE UNIQUE INDEX "Order_paymentInvId_key" ON "Order"("paymentInvId");
