-- Run on PostgreSQL before deploying the Commercial Maturity release.
CREATE TABLE IF NOT EXISTS "api_idempotency_keys" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "key" VARCHAR(255) NOT NULL,
  "requestHash" VARCHAR(64) NOT NULL,
  "statusCode" INTEGER NOT NULL,
  "response" JSONB NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "api_idempotency_keys_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "api_idempotency_keys_organizationId_key_key" ON "api_idempotency_keys"("organizationId", "key");
CREATE INDEX IF NOT EXISTS "api_idempotency_keys_expiresAt_idx" ON "api_idempotency_keys"("expiresAt");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'api_idempotency_keys_organizationId_fkey') THEN
    ALTER TABLE "api_idempotency_keys" ADD CONSTRAINT "api_idempotency_keys_organizationId_fkey"
      FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
