ALTER TABLE "WorkflowPlan" ADD COLUMN "creativeDraftId" TEXT;
CREATE INDEX "WorkflowPlan_creativeDraftId_createdAt_idx"
  ON "WorkflowPlan" ("creativeDraftId", "createdAt");

CREATE TABLE "VisualBriefRevision" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "draftId" TEXT NOT NULL REFERENCES "ContentDraft"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "revision" INTEGER NOT NULL,
  "draftRevision" INTEGER NOT NULL,
  "brandRevision" INTEGER NOT NULL,
  "brandId" TEXT NOT NULL,
  "designerRunId" TEXT NOT NULL,
  "agentPromptRevision" INTEGER NOT NULL,
  "workflowTaskId" TEXT,
  "brief" JSONB NOT NULL,
  "sources" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "VisualBriefRevision_draftId_revision_key"
  ON "VisualBriefRevision" ("draftId", "revision");
CREATE UNIQUE INDEX "VisualBriefRevision_workflowTaskId_key"
  ON "VisualBriefRevision" ("workflowTaskId");
