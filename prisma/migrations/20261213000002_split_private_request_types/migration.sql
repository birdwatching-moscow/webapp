-- Split private requests by kind. Existing PRIVATE_EVENT rows become walks: the kind was never recorded.
ALTER TYPE "RequestType" RENAME VALUE 'PRIVATE_EVENT' TO 'PRIVATE_WALK';
ALTER TYPE "RequestType" ADD VALUE 'PRIVATE_CONSULTATION';
ALTER TYPE "RequestType" ADD VALUE 'PRIVATE_LECTURE';
