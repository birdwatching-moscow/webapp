-- An admin can mark Order.paymentIssue as resolved (who, when, short comment). No backfill: existing flags stay open.
ALTER TABLE "Order" ADD COLUMN "paymentIssueResolvedAt" TIMESTAMPTZ;
ALTER TABLE "Order" ADD COLUMN "paymentIssueResolvedById" TEXT;
ALTER TABLE "Order" ADD COLUMN "paymentIssueResolution" VARCHAR(500);

ALTER TABLE "Order" ADD CONSTRAINT "Order_paymentIssueResolvedById_fkey" FOREIGN KEY ("paymentIssueResolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Resolved time and comment are written and cleared together.
ALTER TABLE "Order" ADD CONSTRAINT "Order_paymentIssueResolution_all_or_nothing" CHECK (("paymentIssueResolvedAt" IS NULL) = ("paymentIssueResolution" IS NULL));
