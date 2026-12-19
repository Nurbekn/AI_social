ALTER TABLE "ContentDraft"
  ADD COLUMN "copyRevision" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "activeImageId" TEXT;
UPDATE "ContentDraft" SET "copyRevision" = revision;

CREATE TABLE "DraftImageAsset" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "requestId" TEXT NOT NULL,
  "requestFingerprint" TEXT NOT NULL,
  "draftId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "draftRevision" INTEGER NOT NULL,
  "appliedRevision" INTEGER,
  "visualRevision" INTEGER,
  "prompt" TEXT,
  "provider" TEXT,
  "model" TEXT,
  "sourceUrl" TEXT,
  "width" INTEGER NOT NULL,
  "height" INTEGER NOT NULL,
  "watermark" TEXT,
  "watermarkPosition" TEXT,
  "bytes" BYTEA,
  "detail" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DraftImageAsset_draftId_fkey"
    FOREIGN KEY ("draftId") REFERENCES "ContentDraft"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "DraftImageAsset_draftId_createdAt_idx" ON "DraftImageAsset" ("draftId", "createdAt");
CREATE UNIQUE INDEX "DraftImageAsset_requestId_key" ON "DraftImageAsset" ("requestId");
CREATE UNIQUE INDEX "ContentDraft_activeImageId_key" ON "ContentDraft" ("activeImageId");
ALTER TABLE "ContentDraft" ADD CONSTRAINT "ContentDraft_activeImageId_fkey"
  FOREIGN KEY ("activeImageId") REFERENCES "DraftImageAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
