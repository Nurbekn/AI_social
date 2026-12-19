-- AlterTable
ALTER TABLE "BrandProfile" ADD COLUMN     "researchPriorities" JSONB;

-- AlterTable
ALTER TABLE "ResearchItem" ADD COLUMN     "canonicalUrl" TEXT,
ADD COLUMN     "clusterKey" TEXT,
ADD COLUMN     "eventDate" TEXT,
ADD COLUMN     "fingerprint" TEXT,
ADD COLUMN     "language" TEXT,
ADD COLUMN     "mediaUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "originalUrl" TEXT,
ADD COLUMN     "provenance" JSONB,
ADD COLUMN     "region" TEXT,
ADD COLUMN     "retrieval" TEXT NOT NULL DEFAULT 'LEGACY',
ADD COLUMN     "sourceId" TEXT,
ADD COLUMN     "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "ScheduledJob" ADD COLUMN     "collectionAttempts" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "WorkflowPlan" ADD COLUMN     "intelligence" JSONB;

-- AlterTable
ALTER TABLE "WorkflowTask" ADD COLUMN     "artifact" JSONB,
ADD COLUMN     "operation" TEXT;

-- CreateTable
CREATE TABLE "ResearchSource" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "hostname" TEXT NOT NULL,
    "adapter" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "validatedAt" TIMESTAMP(3),
    "language" TEXT,
    "region" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "freshnessHours" INTEGER NOT NULL DEFAULT 24,
    "lastAttemptAt" TIMESTAMP(3),
    "lastSuccessAt" TIMESTAMP(3),
    "nextAttemptAt" TIMESTAMP(3),
    "leaseToken" TEXT,
    "leaseExpiresAt" TIMESTAMP(3),
    "etag" TEXT,
    "lastModified" TEXT,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'PROPOSED',
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResearchSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentOpportunity" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "topicKey" TEXT NOT NULL,
    "rationale" TEXT NOT NULL,
    "audience" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "angle" TEXT NOT NULL,
    "evidenceIds" TEXT[],
    "startDate" TEXT NOT NULL,
    "endDate" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "risks" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContentOpportunity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ResearchSource_url_key" ON "ResearchSource"("url");

-- CreateIndex
CREATE INDEX "ResearchSource_enabled_nextAttemptAt_idx" ON "ResearchSource"("enabled", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "ResearchSource_hostname_lastAttemptAt_idx" ON "ResearchSource"("hostname", "lastAttemptAt");

-- CreateIndex
CREATE INDEX "ContentOpportunity_brandId_createdAt_idx" ON "ContentOpportunity"("brandId", "createdAt");

-- CreateIndex
CREATE INDEX "ContentOpportunity_taskId_idx" ON "ContentOpportunity"("taskId");

-- CreateIndex
CREATE UNIQUE INDEX "ContentOpportunity_brandId_topicKey_key" ON "ContentOpportunity"("brandId", "topicKey");

-- CreateIndex
CREATE UNIQUE INDEX "ResearchItem_canonicalUrl_key" ON "ResearchItem"("canonicalUrl");

-- CreateIndex
CREATE INDEX "ResearchItem_fingerprint_idx" ON "ResearchItem"("fingerprint");

-- CreateIndex
CREATE INDEX "ResearchItem_sourceId_collectedAt_idx" ON "ResearchItem"("sourceId", "collectedAt");

-- Preserve the existing public feed defaults.
INSERT INTO "ResearchSource" ("id","name","url","hostname","adapter","category","enabled","validatedAt","language","status")
VALUES
  ('00000000-0000-4000-8000-000000000041','GitHub Changelog','https://github.blog/changelog/feed/','github.blog','RSS','INDUSTRY',true,NULL,'en','BASELINE'),
  ('00000000-0000-4000-8000-000000000042','Node.js','https://nodejs.org/en/feed/blog.xml','nodejs.org','RSS','INDUSTRY',true,NULL,'en','BASELINE'),
  ('00000000-0000-4000-8000-000000000043','Vue.js','https://blog.vuejs.org/feed.rss','blog.vuejs.org','RSS','INDUSTRY',true,NULL,'en','BASELINE');
