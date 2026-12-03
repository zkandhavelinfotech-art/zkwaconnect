-- Run on PostgreSQL before deploying the Business App Coexistence release.
ALTER TABLE "onboardings" ADD COLUMN IF NOT EXISTS "coexistenceStatus" VARCHAR(60);
ALTER TABLE "onboardings" ADD COLUMN IF NOT EXISTS "coexistenceCheckedAt" TIMESTAMP(3);
ALTER TABLE "onboardings" ADD COLUMN IF NOT EXISTS "coexistenceSyncStatus" VARCHAR(60);
