CREATE TABLE `conversation_assignments` (
  `id` VARCHAR(191) NOT NULL,
  `organizationId` VARCHAR(191) NOT NULL,
  `conversationId` VARCHAR(191) NOT NULL,
  `fromUserId` VARCHAR(191) NULL,
  `toUserId` VARCHAR(191) NULL,
  `changedByUserId` VARCHAR(191) NULL,
  `reason` VARCHAR(40) NOT NULL DEFAULT 'MANUAL',
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  INDEX `conversation_assignments_organizationId_conversationId_crea_idx` (`organizationId`, `conversationId`, `createdAt`),
  INDEX `conversation_assignments_organizationId_toUserId_createdAt_idx` (`organizationId`, `toUserId`, `createdAt`),
  CONSTRAINT `conversation_assignments_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `organizations` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `conversation_assignments_conversationId_fkey` FOREIGN KEY (`conversationId`) REFERENCES `conversations` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
