CREATE TABLE "PublicResearchAiCache" (
    "key" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PublicResearchAiCache_pkey"
        PRIMARY KEY ("key")
);

CREATE INDEX "PublicResearchAiCache_expiresAt_idx"
ON "PublicResearchAiCache"("expiresAt");

CREATE INDEX "PublicResearchAiCache_model_idx"
ON "PublicResearchAiCache"("model");
