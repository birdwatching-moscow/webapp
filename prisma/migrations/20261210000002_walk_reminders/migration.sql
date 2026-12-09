-- Per-walk email texts were never sent; emails are now built from the ticket info fields.
ALTER TABLE "Walk" DROP COLUMN "purchaseEmailSubject",
DROP COLUMN "purchaseEmailBody",
DROP COLUMN "emailSubject",
DROP COLUMN "emailBody";

-- Dedup flag for the walk reminder job.
ALTER TABLE "OrderItem" ADD COLUMN "reminderSentAt" TIMESTAMPTZ;
