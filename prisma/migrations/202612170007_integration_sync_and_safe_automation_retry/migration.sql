ALTER TABLE "google_ads_connections" ADD COLUMN IF NOT EXISTS "lastSuccessfulSyncAt" TIMESTAMP(3);
ALTER TABLE "wabas" ADD COLUMN IF NOT EXISTS "lastSuccessfulSyncAt" TIMESTAMP(3);
ALTER TABLE "automation_executions" ADD COLUMN IF NOT EXISTS "retrySafe" BOOLEAN NOT NULL DEFAULT false;
