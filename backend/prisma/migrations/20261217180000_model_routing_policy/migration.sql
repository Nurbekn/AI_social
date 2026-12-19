CREATE TABLE "ModelRoutingPolicy" (
  "id" TEXT NOT NULL DEFAULT 'owner',
  "primary" "ModelPreference" NOT NULL DEFAULT 'GPT',
  "primaryModelId" TEXT,
  "fallback" "ModelPreference" DEFAULT 'GEMINI',
  "fallbackModelId" TEXT,
  CONSTRAINT "ModelRoutingPolicy_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ModelRoutingPolicy_primary_check"
    CHECK ("primary" IN ('GPT', 'GEMINI')),
  CONSTRAINT "ModelRoutingPolicy_fallback_check"
    CHECK (
      "fallback" IS NULL OR
      ("fallback" IN ('GPT', 'GEMINI') AND "fallback" <> "primary")
    )
);
