ALTER TABLE "Agent" ADD COLUMN "legacyKey" TEXT;
ALTER TABLE "Agent" ADD COLUMN "legacyImportHash" TEXT;
UPDATE "Agent" SET "catalogKey" = 'atlas' WHERE id = '00000000-0000-4000-8000-000000000001' AND "catalogKey" IS NULL AND NOT EXISTS (SELECT 1 FROM "Agent" WHERE "catalogKey" = 'atlas');
ALTER TABLE "Agent" ADD COLUMN "responsibilities" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
CREATE UNIQUE INDEX "Agent_legacyKey_key" ON "Agent"("legacyKey");
ALTER TABLE "AgentRun" ADD COLUMN "requestedPreference" TEXT;
CREATE TABLE "ProviderQuota" (
  "provider" TEXT PRIMARY KEY,
  "requests" TIMESTAMP(3)[] NOT NULL DEFAULT ARRAY[]::TIMESTAMP(3)[],
  "cooldownUntil" TIMESTAMP(3)
);
