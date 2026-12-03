-- Run on MySQL 8 before deploying the Business App Coexistence release.
ALTER TABLE `onboardings` ADD COLUMN `coexistenceStatus` VARCHAR(60) NULL;
ALTER TABLE `onboardings` ADD COLUMN `coexistenceCheckedAt` DATETIME(3) NULL;
ALTER TABLE `onboardings` ADD COLUMN `coexistenceSyncStatus` VARCHAR(60) NULL;
