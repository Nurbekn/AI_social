-- CreateEnum
CREATE TYPE "AtlasTurnStatus" AS ENUM ('PENDING', 'COMPLETED', 'DEFERRED', 'FAILED');

-- CreateTable
CREATE TABLE "AtlasTurn" (
    "requestId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "modelPreference" TEXT NOT NULL,
    "reply" TEXT,
    "provider" TEXT,
    "model" TEXT,
    "status" "AtlasTurnStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AtlasTurn_pkey" PRIMARY KEY ("requestId")
);

-- CreateIndex
CREATE INDEX "AtlasTurn_conversationId_createdAt_idx" ON "AtlasTurn"("conversationId", "createdAt");

-- AddForeignKey
ALTER TABLE "AtlasTurn" ADD CONSTRAINT "AtlasTurn_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
