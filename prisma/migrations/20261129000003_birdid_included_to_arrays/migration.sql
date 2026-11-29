-- AlterTable: convert TEXT columns to TEXT[] arrays
ALTER TABLE "BirdId"
  ALTER COLUMN "notIncluded"    TYPE TEXT[] USING ARRAY["notIncluded"]::TEXT[],
  ALTER COLUMN "includedInPrice" TYPE TEXT[] USING ARRAY["includedInPrice"]::TEXT[];

-- Set NOT NULL defaults
ALTER TABLE "BirdId"
  ALTER COLUMN "notIncluded"    SET DEFAULT ARRAY[]::TEXT[],
  ALTER COLUMN "includedInPrice" SET DEFAULT ARRAY[]::TEXT[];

UPDATE "BirdId" SET "notIncluded" = ARRAY[]::TEXT[] WHERE "notIncluded" IS NULL;
UPDATE "BirdId" SET "includedInPrice" = ARRAY[]::TEXT[] WHERE "includedInPrice" IS NULL;

ALTER TABLE "BirdId"
  ALTER COLUMN "notIncluded"    SET NOT NULL,
  ALTER COLUMN "includedInPrice" SET NOT NULL;
