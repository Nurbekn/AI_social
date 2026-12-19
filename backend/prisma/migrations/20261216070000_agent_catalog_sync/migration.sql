ALTER TABLE "Agent" ADD COLUMN "catalogKey" TEXT;
CREATE UNIQUE INDEX "Agent_catalogKey_key" ON "Agent"("catalogKey");
