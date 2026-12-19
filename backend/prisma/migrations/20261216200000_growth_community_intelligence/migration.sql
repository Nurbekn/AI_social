ALTER TABLE "ContentMetric"
  ALTER COLUMN views DROP NOT NULL, ALTER COLUMN reactions DROP NOT NULL,
  ALTER COLUMN comments DROP NOT NULL, ALTER COLUMN shares DROP NOT NULL,
  ADD COLUMN "collectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "publicationId" TEXT, ADD COLUMN "snapshotKey" TEXT,
  ADD COLUMN provenance TEXT, ADD COLUMN reach INTEGER, ADD COLUMN saves INTEGER,
  ADD COLUMN "videoViews" INTEGER, ADD COLUMN "watchSeconds" INTEGER,
  ADD COLUMN "retentionPercent" DOUBLE PRECISION, ADD COLUMN "profileInteractions" INTEGER;
CREATE UNIQUE INDEX "ContentMetric_snapshotKey_key" ON "ContentMetric"("snapshotKey");
CREATE INDEX "ContentMetric_publicationId_capturedAt_idx" ON "ContentMetric"("publicationId","capturedAt");
CREATE TABLE "AudienceSnapshot" (
  id TEXT PRIMARY KEY, "brandId" TEXT NOT NULL, platform TEXT NOT NULL, account TEXT NOT NULL,
  source TEXT NOT NULL, provenance TEXT NOT NULL, followers INTEGER NOT NULL, "capturedAt" TIMESTAMP(3) NOT NULL,
  UNIQUE ("brandId", platform, account, source, "capturedAt")
);
CREATE INDEX "AudienceSnapshot_brandId_capturedAt_idx" ON "AudienceSnapshot"("brandId","capturedAt");
CREATE TABLE "GrowthExperiment" (
  id TEXT PRIMARY KEY, "brandId" TEXT NOT NULL, platform TEXT NOT NULL, title TEXT NOT NULL, hypothesis TEXT NOT NULL,
  metric TEXT NOT NULL, baseline TEXT NOT NULL, variants TEXT[] NOT NULL, "windowHours" INTEGER NOT NULL,
  "minimumSample" INTEGER NOT NULL, confounders TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'proposed',
  assignments JSONB NOT NULL DEFAULT '{}', result JSONB, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "GrowthExperiment_brandId_createdAt_idx" ON "GrowthExperiment"("brandId","createdAt");
CREATE TABLE "GrowthStrategy" (
  id TEXT PRIMARY KEY, "brandId" TEXT NOT NULL, proposal JSONB NOT NULL, status TEXT NOT NULL DEFAULT 'proposed',
  "reviewAt" TIMESTAMP(3) NOT NULL, "memoryId" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "GrowthStrategy_brandId_createdAt_idx" ON "GrowthStrategy"("brandId","createdAt");
CREATE TABLE "CommunitySignal" (
  id TEXT PRIMARY KEY, "brandId" TEXT NOT NULL, platform TEXT NOT NULL, discussion TEXT NOT NULL,
  "externalId" TEXT NOT NULL, "publicationId" TEXT, "occurredAt" TIMESTAMP(3) NOT NULL,
  category TEXT NOT NULL, topic TEXT NOT NULL, summary TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open',
  "proposalId" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("brandId", platform, discussion, "externalId")
);
CREATE INDEX "CommunitySignal_brandId_createdAt_idx" ON "CommunitySignal"("brandId","createdAt");
CREATE TABLE "CommunityPolicy" ("brandId" TEXT PRIMARY KEY, mode TEXT NOT NULL DEFAULT 'disabled');

ALTER TABLE "ContentOpportunity" ADD COLUMN "ownerReviewedFeedback" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "CommunityReply" ADD COLUMN "signalId" TEXT, ADD COLUMN status TEXT NOT NULL DEFAULT 'proposed';
