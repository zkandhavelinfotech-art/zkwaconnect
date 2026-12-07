CREATE TABLE `google_ads_connections` (
  `id` VARCHAR(191) NOT NULL,
  `organizationId` VARCHAR(191) NOT NULL,
  `googleEmail` VARCHAR(191) NULL,
  `refreshTokenEncrypted` TEXT NOT NULL,
  `customerIds` JSON NOT NULL,
  `status` VARCHAR(191) NOT NULL DEFAULT 'CONNECTED',
  `connectedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `google_ads_connections_organizationId_key` (`organizationId`),
  PRIMARY KEY (`id`),
  CONSTRAINT `google_ads_connections_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
