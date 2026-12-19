CREATE TABLE "InstagramCommunityConfig" (
    "id" TEXT NOT NULL DEFAULT 'owner',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "accountId" TEXT,
    "brandId" TEXT,
    "since" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revision" INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY ("id")
);
CREATE TABLE "InstagramCommunityReply" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "commentId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "context" TEXT,
    "reply" TEXT,
    "provider" TEXT,
    "reason" TEXT,
    "externalId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "InstagramCommunityReply_accountId_commentId_key"
ON "InstagramCommunityReply"("accountId", "commentId");
CREATE INDEX "InstagramCommunityReply_status_nextAt_idx"
ON "InstagramCommunityReply"("status", "nextAt");
