-- Snapshot of the ticket type name at checkout; existing rows stay NULL
ALTER TABLE "OrderItem" ADD COLUMN "ticketTypeName" VARCHAR(100);
