ALTER TABLE "AutomationPolicy"
ADD COLUMN "setupCompleted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "setupCompletedAt" TIMESTAMP(3),
ADD COLUMN "setupBrandId" TEXT,
ADD COLUMN "setupChannels" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "researchIntervalHours" INTEGER NOT NULL DEFAULT 4,
ADD COLUMN "nextResearchAt" TIMESTAMP(3);

ALTER TABLE "AutomationPolicy"
ALTER COLUMN "officePaused" SET DEFAULT true;

ALTER TABLE "AutomationPolicy"
ADD CONSTRAINT "research_interval_check"
CHECK ("researchIntervalHours" IN (3, 4, 5, 6));

INSERT INTO "AutomationPolicy" ("id", "updatedAt")
VALUES ('owner', CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

UPDATE "AutomationPolicy"
SET "officePaused" = true,
    "autoPublish" = false,
    "revision" = "revision" + 1
WHERE "id" = 'owner';
