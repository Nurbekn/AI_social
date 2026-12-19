ALTER TABLE "ScheduledJob" ADD COLUMN "draftId" TEXT,
ADD COLUMN "draftRevision" INTEGER,
ADD COLUMN "targetId" TEXT,
ADD COLUMN "policyRevision" INTEGER;
