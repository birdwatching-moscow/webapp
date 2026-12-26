-- No form creates «Задать вопрос» requests any more (request-form-texts): delete the ones left,
-- then recreate RequestType without QUESTION. PostgreSQL cannot drop a value from an enum in place.
DELETE FROM "Request" WHERE "type" = 'QUESTION';

-- AlterEnum
ALTER TYPE "RequestType" RENAME TO "RequestType_old";
CREATE TYPE "RequestType" AS ENUM ('EXPEDITION', 'CERTIFICATE', 'PRIVATE_WALK', 'PRIVATE_CONSULTATION', 'PRIVATE_LECTURE', 'BIRDID');
ALTER TABLE "Request" ALTER COLUMN "type" TYPE "RequestType" USING ("type"::text::"RequestType");
DROP TYPE "RequestType_old";
