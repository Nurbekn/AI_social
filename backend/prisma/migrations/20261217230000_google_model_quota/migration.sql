CREATE TABLE "GoogleModelQuota" (
    "model" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "dailyRequests" INTEGER NOT NULL DEFAULT 0,
    "minuteEvents" JSONB NOT NULL DEFAULT '[]',
    "cooldownUntil" TIMESTAMP(3),

    CONSTRAINT "GoogleModelQuota_pkey"
        PRIMARY KEY ("model")
);
