CREATE TABLE "MeetingSession" (
    "id" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "participantIds" TEXT[],
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "transcript" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "MeetingSession_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MeetingSession_createdAt_idx"
ON "MeetingSession"("createdAt");

CREATE INDEX "MeetingSession_status_idx"
ON "MeetingSession"("status");
