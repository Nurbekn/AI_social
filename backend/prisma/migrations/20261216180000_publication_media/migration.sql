ALTER TABLE "ContentDraft"
  ADD COLUMN "publishingProjectId" TEXT REFERENCES "StudioProject"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD COLUMN "publishingTaskId" TEXT,
  ADD COLUMN "publishingTextOnly" BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT "ContentDraft_publishing_media_selection" CHECK (
    ("publishingProjectId" IS NULL) = ("publishingTaskId" IS NULL)
    AND NOT ("publishingTextOnly" AND "publishingTaskId" IS NOT NULL)
  );
