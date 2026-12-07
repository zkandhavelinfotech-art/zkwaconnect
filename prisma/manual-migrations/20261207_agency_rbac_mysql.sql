ALTER TABLE `partner_members`
  ADD COLUMN `clientScope` JSON NULL,
  ADD COLUMN `accountScope` JSON NULL,
  ADD COLUMN `permissions` JSON NULL,
  ADD COLUMN `alertPreferences` JSON NULL;

CREATE TABLE `partner_invitations` (
  `id` VARCHAR(191) NOT NULL,
  `partnerId` VARCHAR(191) NOT NULL,
  `email` VARCHAR(191) NOT NULL,
  `role` VARCHAR(191) NOT NULL,
  `permissions` JSON NULL,
  `tokenHash` VARCHAR(191) NOT NULL,
  `clientScope` JSON NULL,
  `accountScope` JSON NULL,
  `expiresAt` DATETIME(3) NOT NULL,
  `acceptedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `partner_invitations_tokenHash_key` (`tokenHash`),
  INDEX `partner_invitations_partnerId_email_idx` (`partnerId`, `email`),
  PRIMARY KEY (`id`),
  CONSTRAINT `partner_invitations_partnerId_fkey` FOREIGN KEY (`partnerId`) REFERENCES `partners` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
