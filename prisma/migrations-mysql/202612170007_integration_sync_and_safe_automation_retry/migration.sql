SET @google_sync_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'google_ads_connections' AND COLUMN_NAME = 'lastSuccessfulSyncAt');
SET @google_sync_ddl = IF(@google_sync_exists = 0, 'ALTER TABLE `google_ads_connections` ADD COLUMN `lastSuccessfulSyncAt` DATETIME(3) NULL', 'SELECT 1');
PREPARE add_google_sync FROM @google_sync_ddl; EXECUTE add_google_sync; DEALLOCATE PREPARE add_google_sync;

SET @waba_sync_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'wabas' AND COLUMN_NAME = 'lastSuccessfulSyncAt');
SET @waba_sync_ddl = IF(@waba_sync_exists = 0, 'ALTER TABLE `wabas` ADD COLUMN `lastSuccessfulSyncAt` DATETIME(3) NULL', 'SELECT 1');
PREPARE add_waba_sync FROM @waba_sync_ddl; EXECUTE add_waba_sync; DEALLOCATE PREPARE add_waba_sync;

SET @execution_retry_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'automation_executions' AND COLUMN_NAME = 'retrySafe');
SET @execution_retry_ddl = IF(@execution_retry_exists = 0, 'ALTER TABLE `automation_executions` ADD COLUMN `retrySafe` BOOLEAN NOT NULL DEFAULT false', 'SELECT 1');
PREPARE add_execution_retry FROM @execution_retry_ddl; EXECUTE add_execution_retry; DEALLOCATE PREPARE add_execution_retry;

