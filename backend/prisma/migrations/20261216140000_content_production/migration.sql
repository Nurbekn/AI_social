ALTER TABLE "ContentDraft"
  ALTER COLUMN "designerRunId" DROP NOT NULL,
  ALTER COLUMN "image" DROP NOT NULL,
  ADD COLUMN "productionTaskId" TEXT,
  ADD COLUMN "opportunityId" TEXT,
  ADD COLUMN "language" TEXT,
  ADD COLUMN "sourceIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE UNIQUE INDEX "ContentDraft_productionTaskId_key"
  ON "ContentDraft" ("productionTaskId");
