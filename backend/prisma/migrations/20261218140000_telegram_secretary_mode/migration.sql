ALTER TABLE "TelegramCommunityConfig"
  ADD COLUMN IF NOT EXISTS "secretaryMode" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "businessConnectionId" TEXT,
  ADD COLUMN IF NOT EXISTS "businessOwnerId" TEXT,
  ADD COLUMN IF NOT EXISTS "businessCanReply" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "TelegramCommunityMessage"
  ADD COLUMN IF NOT EXISTS "businessConnectionId" TEXT;
