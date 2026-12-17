-- Add the agency client budget field to an existing PostgreSQL database.
-- Safe to apply more than once; does not modify or remove existing data.
ALTER TABLE "organizations"
  ADD COLUMN IF NOT EXISTS "agencyMonthlyBudget" DECIMAL(14, 2);
