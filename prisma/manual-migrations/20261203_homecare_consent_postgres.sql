-- Prevent inbound enquiries from becoming marketing subscribers without consent.
ALTER TABLE "contacts" ALTER COLUMN "optedIn" SET DEFAULT FALSE;
UPDATE "contacts" SET "optedIn" = FALSE WHERE "source" = 'WHATSAPP_INBOUND';
