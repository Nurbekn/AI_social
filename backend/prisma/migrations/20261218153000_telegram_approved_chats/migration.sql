CREATE TABLE IF NOT EXISTS "TelegramApprovedChat" (
  "chatId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "chatType" TEXT NOT NULL DEFAULT 'supergroup',
  "addedBy" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TelegramApprovedChat_pkey" PRIMARY KEY ("chatId")
);
