CREATE TABLE "StudioProject" (
  "id" TEXT PRIMARY KEY,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('carousel', 'video')),
  "title" TEXT NOT NULL,
  "brandId" TEXT NOT NULL REFERENCES "BrandProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "draftId" TEXT REFERENCES "ContentDraft"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "platform" TEXT NOT NULL CHECK ("platform" IN ('instagram','telegram','linkedin')),
  "language" TEXT NOT NULL CHECK ("language" IN ('uz','en')),
  "source" JSONB,
  "evidence" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "archived" BOOLEAN NOT NULL DEFAULT false,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "StudioProject_archived_updatedAt_idx" ON "StudioProject"("archived", "updatedAt");
CREATE TABLE "StudioRevision" (
  "projectId" TEXT NOT NULL REFERENCES "StudioProject"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "number" INTEGER NOT NULL,
  "spec" JSONB NOT NULL,
  "source" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("projectId", "number")
);
