-- AlterTable: a walk draft may have no guide yet; publishWalk still requires one.
-- The FK stays ON DELETE RESTRICT (declared explicitly in schema.prisma).
ALTER TABLE "Walk" ALTER COLUMN "guideId" DROP NOT NULL;
