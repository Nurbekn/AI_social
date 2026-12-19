-- CreateEnum
CREATE TYPE "AtlasActionStatus" AS ENUM ('PENDING', 'EXECUTED', 'CANCELLED');

-- CreateTable
CREATE TABLE "AtlasActionProposal" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "commandText" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "runAt" TIMESTAMP(3) NOT NULL,
    "status" "AtlasActionStatus" NOT NULL DEFAULT 'PENDING',
    "jobId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AtlasActionProposal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AtlasActionProposal_requestId_key" ON "AtlasActionProposal"("requestId");

-- CreateIndex
CREATE INDEX "AtlasActionProposal_status_expiresAt_idx" ON "AtlasActionProposal"("status", "expiresAt");
