-- Recipients of the site's error-alert emails, editable by SUPERADMIN. Empty = ALERT_EMAIL fallback.
CREATE TABLE "AlertRecipient" (
    "id" TEXT NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,

    CONSTRAINT "AlertRecipient_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AlertRecipient_email_key" ON "AlertRecipient"("email");

ALTER TABLE "AlertRecipient" ADD CONSTRAINT "AlertRecipient_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
