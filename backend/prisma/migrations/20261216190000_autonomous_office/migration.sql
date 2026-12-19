ALTER TABLE "AutomationPolicy" ADD COLUMN "officePaused" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ScheduledJob" ADD COLUMN "officeKey" TEXT,
  ADD COLUMN "officeRepeatDays" INTEGER, ADD COLUMN "officeClock" TEXT,
  ADD COLUMN "officeLanguage" TEXT;
CREATE UNIQUE INDEX "ScheduledJob_officeKey_key" ON "ScheduledJob"("officeKey");
ALTER TABLE "WorkflowPlan" ADD COLUMN "officeManaged" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ContentDraft" ADD COLUMN "automaticHold" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "BrandOffice" (
  "brandId" TEXT PRIMARY KEY REFERENCES "BrandProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  mode "OperatingMode" NOT NULL DEFAULT 'COPILOT',
  paused BOOLEAN NOT NULL DEFAULT false,
  "reserveTarget" INTEGER NOT NULL DEFAULT 0,
  "freshnessDays" INTEGER NOT NULL DEFAULT 7,
  "dailyPostLimit" INTEGER NOT NULL DEFAULT 2,
  channel TEXT NOT NULL DEFAULT 'telegram',
  language TEXT NOT NULL DEFAULT 'en',
  "dailyWorkflowBudget" INTEGER NOT NULL DEFAULT 1,
  "preferredFormats" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "priorityTopics" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "preferEvergreen" BOOLEAN NOT NULL DEFAULT false,
  revision INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE "OfficeInboxItem" (
  id TEXT PRIMARY KEY, "dedupeKey" TEXT NOT NULL UNIQUE, kind TEXT NOT NULL,
  priority TEXT NOT NULL, title TEXT NOT NULL, message TEXT NOT NULL,
  origin TEXT NOT NULL, reference TEXT, evidence JSONB, "nextAction" TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'unread', "snoozedUntil" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "OfficeInboxItem_status_createdAt_idx" ON "OfficeInboxItem"("status", "createdAt");

CREATE TABLE "BrandOnboarding" (
  id TEXT PRIMARY KEY, proposal JSONB NOT NULL, "brandId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
