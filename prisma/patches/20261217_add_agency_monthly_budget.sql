-- Add the agency client budget field to an existing MySQL/MariaDB database.
-- Safe to import more than once; does not modify or remove existing data.
SET @agency_budget_column_exists = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'organizations'
    AND COLUMN_NAME = 'agencyMonthlyBudget'
);

SET @agency_budget_patch_sql = IF(
  @agency_budget_column_exists = 0,
  'ALTER TABLE `organizations` ADD COLUMN `agencyMonthlyBudget` DECIMAL(14, 2) NULL',
  'SELECT ''organizations.agencyMonthlyBudget already exists'' AS patch_status'
);

PREPARE agency_budget_patch FROM @agency_budget_patch_sql;
EXECUTE agency_budget_patch;
DEALLOCATE PREPARE agency_budget_patch;
