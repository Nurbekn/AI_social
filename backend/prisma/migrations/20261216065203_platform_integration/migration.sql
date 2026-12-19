-- CreateEnum
CREATE TYPE "PublicationStatus" AS ENUM ('PUBLISHING', 'PUBLISHED', 'FAILED', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "OperatingMode" AS ENUM ('COPILOT', 'AUTONOMOUS');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('WAITING', 'READY', 'RUNNING', 'COMPLETED', 'PARTIAL', 'FAILED', 'DEFERRED', 'UNKNOWN', 'CANCELLED');

-- CreateTable
CREATE TABLE "Publication" (
    "id" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,
    "draftRevision" INTEGER NOT NULL,
    "platform" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "externalId" TEXT,
    "status" "PublicationStatus" NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Publication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutomationPolicy" (
    "id" TEXT NOT NULL,
    "mode" "OperatingMode" NOT NULL DEFAULT 'COPILOT',
    "autoPublish" BOOLEAN NOT NULL DEFAULT false,
    "dailyPostLimit" INTEGER NOT NULL DEFAULT 2,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AutomationPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemoryNote" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemoryNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScheduledJob" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "agentId" TEXT,
    "brandId" TEXT,
    "task" TEXT,
    "noteIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "runAt" TIMESTAMP(3) NOT NULL,
    "autoRun" BOOLEAN NOT NULL DEFAULT false,
    "status" "JobStatus" NOT NULL DEFAULT 'WAITING',
    "agentRunId" TEXT,
    "summary" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "ScheduledJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Publication_status_idx" ON "Publication"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Publication_draftId_platform_targetId_key" ON "Publication"("draftId", "platform", "targetId");

-- CreateIndex
CREATE INDEX "MemoryNote_brandId_category_createdAt_idx" ON "MemoryNote"("brandId", "category", "createdAt");

-- CreateIndex
CREATE INDEX "ScheduledJob_status_runAt_idx" ON "ScheduledJob"("status", "runAt");

-- AddForeignKey
ALTER TABLE "MemoryNote" ADD CONSTRAINT "MemoryNote_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "BrandProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
