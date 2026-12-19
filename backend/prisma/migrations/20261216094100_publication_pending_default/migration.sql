ALTER TABLE "PublicationAttempt" ALTER COLUMN "status" SET DEFAULT 'PENDING';

-- Older attempts lack submission metadata. Reserve conservatively based on their
-- creation time and require reconciliation for uncertain deliveries.
INSERT INTO "PublicationAttempt" (
  "id", "publicationId", "sequence", "status", "policyRevision", "autonomous",
  "reservedAt", "submittedAt", "completedAt", "externalId", "reason", "createdAt"
)
SELECT "id", "id", 1, "status", 0, false, "createdAt", NULL,
  "publishedAt", "externalId", 'LEGACY_PUBLICATION_MIGRATED', "createdAt"
FROM "Publication";
