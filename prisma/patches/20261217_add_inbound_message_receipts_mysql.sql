-- Add an idempotent claim table for inbound WhatsApp messages.
-- Safe for repeated application; it does not alter existing message records.
CREATE TABLE IF NOT EXISTS `inbound_message_receipts` (
  `id` VARCHAR(191) NOT NULL,
  `organizationId` VARCHAR(191) NOT NULL,
  `externalMessageId` VARCHAR(191) NOT NULL,
  `status` VARCHAR(191) NOT NULL DEFAULT 'PROCESSING',
  `error` TEXT NULL,
  `processedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  INDEX `inbound_message_receipts_status_createdAt_idx` (`status`, `createdAt`),
  UNIQUE INDEX `inbound_message_receipts_organizationId_externalMessageId_key` (`organizationId`, `externalMessageId`),
  PRIMARY KEY (`id`),
  CONSTRAINT `inbound_message_receipts_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `organizations` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

