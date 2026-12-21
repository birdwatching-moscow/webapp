-- CreateTable: new first-touch visitors per Moscow day and source (visitor-conversion). Aggregate only.
CREATE TABLE "SourceVisit" (
    "id" SERIAL NOT NULL,
    "day" DATE NOT NULL,
    "source" VARCHAR(40) NOT NULL DEFAULT '',
    "medium" VARCHAR(40) NOT NULL DEFAULT '',
    "campaign" VARCHAR(60) NOT NULL DEFAULT '',
    "referrerHost" VARCHAR(100) NOT NULL DEFAULT '',
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SourceVisit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SourceVisit_day_source_medium_campaign_referrerHost_key" ON "SourceVisit"("day", "source", "medium", "campaign", "referrerHost");
