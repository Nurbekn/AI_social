ALTER TABLE "AutomationPolicy"
ADD COLUMN "setupPrimaryTargetId" TEXT,
ADD COLUMN "setupAllowTextOnly" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "setupOwnerAlerts" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "ContentOpportunity"
ADD COLUMN "urgent" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "ScheduledPublicationSlot" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "brandId" TEXT NOT NULL,
  "platform" TEXT NOT NULL,
  "scheduledAt" TIMESTAMP(3) NOT NULL,
  "draftId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'CLAIMED',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "ScheduledPublicationSlot_brandId_scheduledAt_idx"
ON "ScheduledPublicationSlot" ("brandId", "scheduledAt");

CREATE TABLE "OwnerAlertDelivery" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "status" TEXT NOT NULL DEFAULT 'CLAIMED',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
