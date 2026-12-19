-- CreateEnum
CREATE TYPE "WorkflowTaskStatus" AS ENUM ('QUEUED', 'WAITING_DEPENDENCY', 'WAITING_APPROVAL', 'RUNNING', 'DEFERRED', 'PAUSED', 'COMPLETED', 'FAILED', 'CANCELLED', 'INTERRUPTED');

-- AlterTable
ALTER TABLE "Approval" ADD COLUMN     "payload" JSONB,
ADD COLUMN     "sourceRequestId" TEXT;

-- AlterTable
ALTER TABLE "AtlasTurn" ADD COLUMN     "execution" JSONB;

-- AlterTable
ALTER TABLE "ScheduledJob" ADD COLUMN     "repeatDailyTimezone" TEXT;

-- CreateTable
CREATE TABLE "WorkflowPlan" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "command" TEXT NOT NULL,
    "objective" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3),
    "brandId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkflowPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowTask" (
    "id" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "deliverable" TEXT NOT NULL,
    "criteria" TEXT NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "dependencies" TEXT[],
    "inputRunIds" TEXT[],
    "status" "WorkflowTaskStatus" NOT NULL DEFAULT 'QUEUED',
    "runAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "revisions" INTEGER NOT NULL DEFAULT 0,
    "requestId" TEXT,
    "runId" TEXT,
    "detail" TEXT,
    "reviewRunId" TEXT,
    "feedback" TEXT,
    "leaseExpiresAt" TIMESTAMP(3),

    CONSTRAINT "WorkflowTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowEvent" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "status" "WorkflowTaskStatus" NOT NULL,
    "attempt" INTEGER NOT NULL,
    "requestId" TEXT,
    "runId" TEXT,
    "detail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkflowEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicationBlackout" (
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PublicationBlackout_pkey" PRIMARY KEY ("startsAt")
);

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowPlan_requestId_key" ON "WorkflowPlan"("requestId");

-- CreateIndex
CREATE INDEX "WorkflowTask_status_runAt_idx" ON "WorkflowTask"("status", "runAt");

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowTask_workflowId_key_key" ON "WorkflowTask"("workflowId", "key");

-- CreateIndex
CREATE INDEX "WorkflowEvent_taskId_createdAt_idx" ON "WorkflowEvent"("taskId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Approval_sourceRequestId_key" ON "Approval"("sourceRequestId");

-- AddForeignKey
ALTER TABLE "WorkflowTask" ADD CONSTRAINT "WorkflowTask_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "WorkflowPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowEvent" ADD CONSTRAINT "WorkflowEvent_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "WorkflowTask"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

