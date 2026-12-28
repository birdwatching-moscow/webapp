-- birdid-application-form: BirdID applications are stored as requests; the external form link is gone.
ALTER TYPE "RequestType" ADD VALUE 'BIRDID';

ALTER TABLE "BirdId" DROP COLUMN "formUrl";
