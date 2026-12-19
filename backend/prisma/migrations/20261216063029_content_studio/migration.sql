-- CreateTable
CREATE TABLE "ContentDraft" (
    "id" TEXT NOT NULL,
    "copyRunId" TEXT NOT NULL,
    "designerRunId" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "image" BYTEA NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContentDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ContentDraft_copyRunId_key" ON "ContentDraft"("copyRunId");

-- CreateIndex
CREATE UNIQUE INDEX "ContentDraft_designerRunId_key" ON "ContentDraft"("designerRunId");

-- CreateIndex
CREATE INDEX "ContentDraft_createdAt_idx" ON "ContentDraft"("createdAt");
