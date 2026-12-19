ALTER TABLE "AutomationPolicy"
ADD COLUMN "setupPublishTimes" TEXT[] NOT NULL
DEFAULT ARRAY[]::TEXT[];
