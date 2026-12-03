-- Run on MySQL before deploying the Commercial Maturity release.
CREATE TABLE IF NOT EXISTS `api_idempotency_keys` (
  `id` VARCHAR(191) NOT NULL,
  `organizationId` VARCHAR(191) NOT NULL,
  `key` VARCHAR(255) NOT NULL,
  `requestHash` VARCHAR(64) NOT NULL,
  `statusCode` INT NOT NULL,
  `response` JSON NOT NULL,
  `expiresAt` DATETIME(3) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `api_idempotency_keys_organizationId_key_key` (`organizationId`, `key`),
  KEY `api_idempotency_keys_expiresAt_idx` (`expiresAt`),
  CONSTRAINT `api_idempotency_keys_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `organizations`(`id`) ON DELETE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
