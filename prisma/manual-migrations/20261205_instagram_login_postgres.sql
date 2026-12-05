-- Add direct Instagram Login support without requiring a Facebook Page.
ALTER TABLE "instagram_accounts" ALTER COLUMN "pageId" DROP NOT NULL;
ALTER TABLE "instagram_accounts" ALTER COLUMN "pageName" DROP NOT NULL;
ALTER TABLE "instagram_accounts" ALTER COLUMN "pageTokenEncrypted" TYPE TEXT;
ALTER TABLE "instagram_accounts" ADD COLUMN "connectionType" TEXT NOT NULL DEFAULT 'FACEBOOK_LOGIN';
