ALTER TYPE "AgentRunStatus" ADD VALUE 'BLOCKED';
ALTER TABLE "Agent" ADD COLUMN "roleSpec" JSONB, ADD COLUMN "roleRevision" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "AgentRun" ADD COLUMN "brandId" TEXT, ADD COLUMN "result" JSONB,
  ADD COLUMN "runtimeAudit" JSONB, ADD COLUMN "contextKey" TEXT;
CREATE TABLE "AgentMemory" (
  "id" TEXT PRIMARY KEY,
  "agentId" TEXT REFERENCES "Agent"("id") ON DELETE RESTRICT,
  "brandId" TEXT REFERENCES "BrandProfile"("id") ON DELETE RESTRICT,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('knowledge', 'preference', 'lesson', 'work')),
  "content" TEXT NOT NULL,
  "provenance" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "archivedAt" TIMESTAMP(3)
);
CREATE INDEX "AgentMemory_agentId_brandId_archivedAt_idx" ON "AgentMemory"("agentId", "brandId", "archivedAt");
