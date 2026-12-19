CREATE TABLE "TaskModelOverride" (
    "task" TEXT NOT NULL,
    "geminiModelId" TEXT,
    "gptModelId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TaskModelOverride_pkey"
        PRIMARY KEY ("task")
);
