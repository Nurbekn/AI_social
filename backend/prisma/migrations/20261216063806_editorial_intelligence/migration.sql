-- AlterTable
ALTER TABLE "ContentDraft" ADD COLUMN     "editorialBriefId" TEXT,
ADD COLUMN     "platform" TEXT,
ADD COLUMN     "sourceUrls" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "BrandProfile" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "audience" TEXT NOT NULL,
    "tone" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "keywords" TEXT[],
    "rules" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrandProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketBrief" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "brandRevision" INTEGER NOT NULL,
    "brandContext" TEXT NOT NULL,
    "evidence" TEXT NOT NULL,
    "sourceUrls" TEXT[],
    "researchRunId" TEXT NOT NULL,
    "trendRunId" TEXT NOT NULL,
    "analysis" TEXT NOT NULL,
    "recommendation" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketBrief_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MarketBrief_researchRunId_key" ON "MarketBrief"("researchRunId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketBrief_trendRunId_key" ON "MarketBrief"("trendRunId");

-- CreateIndex
CREATE INDEX "MarketBrief_brandId_createdAt_idx" ON "MarketBrief"("brandId", "createdAt");

-- AddForeignKey
ALTER TABLE "MarketBrief" ADD CONSTRAINT "MarketBrief_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "BrandProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
