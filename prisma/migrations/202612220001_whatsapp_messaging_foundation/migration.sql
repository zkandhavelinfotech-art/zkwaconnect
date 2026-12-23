ALTER TABLE "meta_connections" ADD COLUMN IF NOT EXISTS "grantedScopes" JSONB;
ALTER TABLE "meta_connections" ADD COLUMN IF NOT EXISTS "authorizationPurpose" VARCHAR(40);
ALTER TABLE "meta_connections" ADD COLUMN IF NOT EXISTS "providerAppId" VARCHAR(32);
ALTER TABLE "meta_connections" ADD COLUMN IF NOT EXISTS "loginConfigId" VARCHAR(64);
ALTER TABLE "meta_connections" ADD COLUMN IF NOT EXISTS "lastValidatedAt" TIMESTAMP(3);
ALTER TABLE "webhook_events" ADD COLUMN IF NOT EXISTS "dedupeKey" VARCHAR(64);
CREATE UNIQUE INDEX IF NOT EXISTS "webhook_events_dedupeKey_key" ON "webhook_events"("dedupeKey");

CREATE TABLE IF NOT EXISTS "message_jobs" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "phoneNumberId" TEXT NOT NULL,
  "idempotencyKey" VARCHAR(191) NOT NULL,
  "dedupeKey" VARCHAR(64) NOT NULL,
  "payload" JSONB NOT NULL,
  "summary" TEXT NOT NULL,
  "metadata" JSONB,
  "mediaUrl" VARCHAR(1000),
  "status" VARCHAR(24) NOT NULL DEFAULT 'QUEUED',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 5,
  "scheduledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lockedAt" TIMESTAMP(3),
  "externalMessageId" VARCHAR(191),
  "lastError" TEXT,
  "sentAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "message_jobs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "message_jobs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "message_jobs_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "message_jobs_phoneNumberId_fkey" FOREIGN KEY ("phoneNumberId") REFERENCES "phone_numbers"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "message_jobs_dedupeKey_key" ON "message_jobs"("dedupeKey");
CREATE INDEX IF NOT EXISTS "message_jobs_status_nextAttemptAt_idx" ON "message_jobs"("status", "nextAttemptAt");
CREATE INDEX IF NOT EXISTS "message_jobs_organizationId_createdAt_idx" ON "message_jobs"("organizationId", "createdAt");

CREATE TABLE IF NOT EXISTS "contact_consents" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "contactId" TEXT NOT NULL,
  "channel" VARCHAR(24) NOT NULL DEFAULT 'WHATSAPP',
  "purpose" VARCHAR(40) NOT NULL,
  "action" VARCHAR(16) NOT NULL,
  "source" VARCHAR(80) NOT NULL,
  "disclosureVersion" VARCHAR(80),
  "evidenceRef" VARCHAR(500),
  "details" JSONB,
  "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "contact_consents_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "contact_consents_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "contact_consents_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "contact_consents_organizationId_contactId_purpose_capturedAt_idx" ON "contact_consents"("organizationId", "contactId", "purpose", "capturedAt");
CREATE INDEX IF NOT EXISTS "contact_consents_organizationId_action_capturedAt_idx" ON "contact_consents"("organizationId", "action", "capturedAt");

CREATE TABLE IF NOT EXISTS "messaging_usage_events" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "providerMessageId" VARCHAR(191) NOT NULL,
  "dedupeKey" VARCHAR(64) NOT NULL,
  "eventType" VARCHAR(24) NOT NULL,
  "category" VARCHAR(24) NOT NULL,
    "pricingModel" VARCHAR(40),
  "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
  "metaCost" DECIMAL(14,4),
  "platformFee" DECIMAL(14,4),
  "rateCardVersion" VARCHAR(80),
  "occurredAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "messaging_usage_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "messaging_usage_events_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "messaging_usage_events_dedupeKey_key" ON "messaging_usage_events"("dedupeKey");
CREATE INDEX IF NOT EXISTS "messaging_usage_events_organizationId_category_occurredAt_idx" ON "messaging_usage_events"("organizationId", "category", "occurredAt");
