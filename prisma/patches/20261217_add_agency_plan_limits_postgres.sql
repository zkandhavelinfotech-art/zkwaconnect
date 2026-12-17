-- Add agency plan limits to an existing PostgreSQL database.
-- Existing non-null limits are preserved; this patch can be applied repeatedly.
ALTER TABLE "plans" ADD COLUMN IF NOT EXISTS "maxClients" INTEGER;
ALTER TABLE "plans" ADD COLUMN IF NOT EXISTS "maxAdAccounts" INTEGER;

UPDATE "plans" SET "maxClients" = CASE "slug"
  WHEN 'enterprise' THEN 25 ELSE 0 END WHERE "maxClients" IS NULL;
UPDATE "plans" SET "maxAdAccounts" = CASE "slug"
  WHEN 'starter' THEN 1 WHEN 'business' THEN 3 WHEN 'professional' THEN 10
  WHEN 'enterprise' THEN 50 ELSE 0 END WHERE "maxAdAccounts" IS NULL;
