SET @granted_scopes_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meta_connections' AND COLUMN_NAME = 'grantedScopes');
SET @granted_scopes_ddl = IF(@granted_scopes_exists = 0, 'ALTER TABLE `meta_connections` ADD COLUMN `grantedScopes` JSON NULL', 'SELECT 1');
PREPARE add_granted_scopes FROM @granted_scopes_ddl; EXECUTE add_granted_scopes; DEALLOCATE PREPARE add_granted_scopes;
SET @authorization_purpose_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meta_connections' AND COLUMN_NAME = 'authorizationPurpose');
SET @authorization_purpose_ddl = IF(@authorization_purpose_exists = 0, 'ALTER TABLE `meta_connections` ADD COLUMN `authorizationPurpose` VARCHAR(40) NULL', 'SELECT 1');
PREPARE add_authorization_purpose FROM @authorization_purpose_ddl; EXECUTE add_authorization_purpose; DEALLOCATE PREPARE add_authorization_purpose;
SET @provider_app_id_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meta_connections' AND COLUMN_NAME = 'providerAppId');
SET @provider_app_id_ddl = IF(@provider_app_id_exists = 0, 'ALTER TABLE `meta_connections` ADD COLUMN `providerAppId` VARCHAR(32) NULL', 'SELECT 1');
PREPARE add_provider_app_id FROM @provider_app_id_ddl; EXECUTE add_provider_app_id; DEALLOCATE PREPARE add_provider_app_id;
SET @login_config_id_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meta_connections' AND COLUMN_NAME = 'loginConfigId');
SET @login_config_id_ddl = IF(@login_config_id_exists = 0, 'ALTER TABLE `meta_connections` ADD COLUMN `loginConfigId` VARCHAR(64) NULL', 'SELECT 1');
PREPARE add_login_config_id FROM @login_config_id_ddl; EXECUTE add_login_config_id; DEALLOCATE PREPARE add_login_config_id;
SET @last_validated_at_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meta_connections' AND COLUMN_NAME = 'lastValidatedAt');
SET @last_validated_at_ddl = IF(@last_validated_at_exists = 0, 'ALTER TABLE `meta_connections` ADD COLUMN `lastValidatedAt` DATETIME(3) NULL', 'SELECT 1');
PREPARE add_last_validated_at FROM @last_validated_at_ddl; EXECUTE add_last_validated_at; DEALLOCATE PREPARE add_last_validated_at;
SET @webhook_dedupe_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'webhook_events' AND COLUMN_NAME = 'dedupeKey');
SET @webhook_dedupe_ddl = IF(@webhook_dedupe_exists = 0, 'ALTER TABLE `webhook_events` ADD COLUMN `dedupeKey` VARCHAR(64) NULL', 'SELECT 1');
PREPARE add_webhook_dedupe FROM @webhook_dedupe_ddl; EXECUTE add_webhook_dedupe; DEALLOCATE PREPARE add_webhook_dedupe;
SET @webhook_dedupe_index_exists = (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'webhook_events' AND INDEX_NAME = 'webhook_events_dedupeKey_key');
SET @webhook_dedupe_index_ddl = IF(@webhook_dedupe_index_exists = 0, 'CREATE UNIQUE INDEX `webhook_events_dedupeKey_key` ON `webhook_events` (`dedupeKey`)', 'SELECT 1');
PREPARE add_webhook_dedupe_index FROM @webhook_dedupe_index_ddl; EXECUTE add_webhook_dedupe_index; DEALLOCATE PREPARE add_webhook_dedupe_index;

CREATE TABLE IF NOT EXISTS `message_jobs` (
  `id` VARCHAR(191) NOT NULL,
  `organizationId` VARCHAR(191) NOT NULL,
  `conversationId` VARCHAR(191) NOT NULL,
  `phoneNumberId` VARCHAR(191) NOT NULL,
  `idempotencyKey` VARCHAR(191) NOT NULL,
  `dedupeKey` VARCHAR(64) NOT NULL,
  `payload` JSON NOT NULL,
  `summary` TEXT NOT NULL,
  `metadata` JSON NULL,
  `mediaUrl` VARCHAR(1000) NULL,
  `status` VARCHAR(24) NOT NULL DEFAULT 'QUEUED',
  `attempts` INTEGER NOT NULL DEFAULT 0,
  `maxAttempts` INTEGER NOT NULL DEFAULT 5,
  `scheduledAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `nextAttemptAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `lockedAt` DATETIME(3) NULL,
  `externalMessageId` VARCHAR(191) NULL,
  `lastError` TEXT NULL,
  `sentAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `message_jobs_dedupeKey_key` (`dedupeKey`),
  KEY `message_jobs_status_nextAttemptAt_idx` (`status`, `nextAttemptAt`),
  KEY `message_jobs_organizationId_createdAt_idx` (`organizationId`, `createdAt`),
  CONSTRAINT `message_jobs_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `organizations` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `message_jobs_conversationId_fkey` FOREIGN KEY (`conversationId`) REFERENCES `conversations` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `message_jobs_phoneNumberId_fkey` FOREIGN KEY (`phoneNumberId`) REFERENCES `phone_numbers` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `contact_consents` (
  `id` VARCHAR(191) NOT NULL,
  `organizationId` VARCHAR(191) NOT NULL,
  `contactId` VARCHAR(191) NOT NULL,
  `channel` VARCHAR(24) NOT NULL DEFAULT 'WHATSAPP',
  `purpose` VARCHAR(40) NOT NULL,
  `action` VARCHAR(16) NOT NULL,
  `source` VARCHAR(80) NOT NULL,
  `disclosureVersion` VARCHAR(80) NULL,
  `evidenceRef` VARCHAR(500) NULL,
  `details` JSON NULL,
  `capturedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `contact_consents_organizationId_contactId_purpose_capturedAt_idx` (`organizationId`, `contactId`, `purpose`, `capturedAt`),
  KEY `contact_consents_organizationId_action_capturedAt_idx` (`organizationId`, `action`, `capturedAt`),
  CONSTRAINT `contact_consents_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `organizations` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `contact_consents_contactId_fkey` FOREIGN KEY (`contactId`) REFERENCES `contacts` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `messaging_usage_events` (
  `id` VARCHAR(191) NOT NULL,
  `organizationId` VARCHAR(191) NOT NULL,
  `providerMessageId` VARCHAR(191) NOT NULL,
  `dedupeKey` VARCHAR(64) NOT NULL,
  `eventType` VARCHAR(24) NOT NULL,
  `category` VARCHAR(24) NOT NULL,
    `pricingModel` VARCHAR(40) NULL,
  `currency` VARCHAR(3) NOT NULL DEFAULT 'INR',
  `metaCost` DECIMAL(14,4) NULL,
  `platformFee` DECIMAL(14,4) NULL,
  `rateCardVersion` VARCHAR(80) NULL,
  `occurredAt` DATETIME(3) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `messaging_usage_events_dedupeKey_key` (`dedupeKey`),
  KEY `messaging_usage_events_organizationId_category_occurredAt_idx` (`organizationId`, `category`, `occurredAt`),
  CONSTRAINT `messaging_usage_events_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `organizations` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
