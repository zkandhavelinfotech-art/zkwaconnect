-- Track an agency's monthly advertising budget for each client workspace.
ALTER TABLE `organizations`
  ADD COLUMN `agencyMonthlyBudget` DECIMAL(14,2) NULL;
