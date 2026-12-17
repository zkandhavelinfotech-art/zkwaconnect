-- Idempotently repair agency columns on older adopted schemas; clean installs
-- already include these fields in the baseline.
SET @agency_budget_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'organizations' AND COLUMN_NAME = 'agencyMonthlyBudget');
SET @agency_budget_ddl = IF(@agency_budget_exists = 0,
  'ALTER TABLE `organizations` ADD COLUMN `agencyMonthlyBudget` DECIMAL(14,2) NULL',
  'SELECT ''organizations.agencyMonthlyBudget already exists'' AS patch_status');
PREPARE add_agency_budget FROM @agency_budget_ddl;
EXECUTE add_agency_budget;
DEALLOCATE PREPARE add_agency_budget;

SET @max_clients_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'plans' AND COLUMN_NAME = 'maxClients');
SET @max_clients_ddl = IF(@max_clients_exists = 0, 'ALTER TABLE `plans` ADD COLUMN `maxClients` INTEGER NULL',
  'SELECT ''plans.maxClients already exists'' AS patch_status');
PREPARE add_max_clients FROM @max_clients_ddl;
EXECUTE add_max_clients;
DEALLOCATE PREPARE add_max_clients;

SET @max_ad_accounts_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'plans' AND COLUMN_NAME = 'maxAdAccounts');
SET @max_ad_accounts_ddl = IF(@max_ad_accounts_exists = 0, 'ALTER TABLE `plans` ADD COLUMN `maxAdAccounts` INTEGER NULL',
  'SELECT ''plans.maxAdAccounts already exists'' AS patch_status');
PREPARE add_max_ad_accounts FROM @max_ad_accounts_ddl;
EXECUTE add_max_ad_accounts;
DEALLOCATE PREPARE add_max_ad_accounts;

UPDATE `plans` SET `maxClients` = CASE `slug` WHEN 'enterprise' THEN 25 ELSE 0 END WHERE `maxClients` IS NULL;
UPDATE `plans` SET `maxAdAccounts` = CASE `slug`
  WHEN 'starter' THEN 1 WHEN 'business' THEN 3 WHEN 'professional' THEN 10 WHEN 'enterprise' THEN 50 ELSE 0 END
WHERE `maxAdAccounts` IS NULL;
