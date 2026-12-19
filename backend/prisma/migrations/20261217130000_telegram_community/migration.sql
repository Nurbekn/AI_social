CREATE TABLE "TelegramCommunityConfig" (
    "id" TEXT NOT NULL DEFAULT 'owner', "enabled" BOOLEAN NOT NULL DEFAULT false,
    "privateDM" BOOLEAN NOT NULL DEFAULT false, "brandId" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "since" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY ("id")
);
CREATE TABLE "TelegramCommunityMessage" (
    "id" TEXT NOT NULL, "brandId" TEXT NOT NULL, "chatId" TEXT NOT NULL,
    "messageId" INTEGER NOT NULL, "senderId" TEXT NOT NULL, "scope" TEXT NOT NULL,
    "text" TEXT NOT NULL, "context" TEXT, "reply" TEXT, "provider" TEXT,
    "reason" TEXT, "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TelegramCommunityMessage_chatId_messageId_key"
ON "TelegramCommunityMessage"("chatId", "messageId");
CREATE INDEX "TelegramCommunityMessage_status_nextAt_idx"
ON "TelegramCommunityMessage"("status", "nextAt");
CREATE INDEX "TelegramCommunityMessage_chatId_senderId_createdAt_idx"
ON "TelegramCommunityMessage"("chatId", "senderId", "createdAt");
