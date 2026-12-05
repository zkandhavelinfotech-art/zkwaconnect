-- Add direct Instagram Login support without requiring a Facebook Page.
ALTER TABLE `instagram_accounts`
  MODIFY COLUMN `pageId` VARCHAR(191) NULL,
  MODIFY COLUMN `pageName` VARCHAR(191) NULL,
  MODIFY COLUMN `pageTokenEncrypted` TEXT NOT NULL,
  ADD COLUMN `connectionType` VARCHAR(191) NOT NULL DEFAULT 'FACEBOOK_LOGIN';
