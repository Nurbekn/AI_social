-- CreateTable
CREATE TABLE "ResearchItem" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "collectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResearchItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ResearchItem_url_key" ON "ResearchItem"("url");

-- CreateIndex
CREATE INDEX "ResearchItem_publishedAt_idx" ON "ResearchItem"("publishedAt");

-- CreateIndex
CREATE INDEX "ResearchItem_source_idx" ON "ResearchItem"("source");
