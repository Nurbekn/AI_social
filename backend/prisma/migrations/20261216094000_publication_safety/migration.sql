ALTER TYPE "PublicationStatus" RENAME VALUE 'UNKNOWN' TO 'UNCERTAIN';
ALTER TYPE "PublicationStatus" ADD VALUE 'PENDING' BEFORE 'PUBLISHING';

ALTER TABLE "AutomationPolicy"
  ADD COLUMN "emergencyStop" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "ScheduledJob"
  ADD COLUMN "leaseToken" TEXT,
  ADD COLUMN "leaseExpiresAt" TIMESTAMP(3);

CREATE INDEX "ScheduledJob_status_leaseExpiresAt_idx"
  ON "ScheduledJob"("status", "leaseExpiresAt");

CREATE TABLE "PublicationAttempt" (
  "id" TEXT NOT NULL,
  "publicationId" TEXT NOT NULL,
  "sequence" INTEGER NOT NULL,
  "status" "PublicationStatus" NOT NULL,
  "policyRevision" INTEGER NOT NULL,
  "autonomous" BOOLEAN NOT NULL,
  "leaseExpiresAt" TIMESTAMP(3),
  "reservedAt" TIMESTAMP(3),
  "submittedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "externalId" TEXT,
  "reason" TEXT,
  "retryable" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PublicationAttempt_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PublicationAttempt_publicationId_fkey" FOREIGN KEY ("publicationId")
    REFERENCES "Publication"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "PublicationAttempt_publicationId_sequence_key"
  ON "PublicationAttempt"("publicationId", "sequence");
CREATE INDEX "PublicationAttempt_status_leaseExpiresAt_idx"
  ON "PublicationAttempt"("status", "leaseExpiresAt");
CREATE INDEX "PublicationAttempt_reservedAt_idx"
  ON "PublicationAttempt"("reservedAt");

UPDATE "Publication" SET "status" = 'UNCERTAIN' WHERE "status" = 'PUBLISHING';
