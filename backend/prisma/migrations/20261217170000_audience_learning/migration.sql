ALTER TABLE "CommunityPolicy"
ADD COLUMN "audienceLearning" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "CommunitySignal"
ADD COLUMN "source" TEXT NOT NULL DEFAULT 'owner';
