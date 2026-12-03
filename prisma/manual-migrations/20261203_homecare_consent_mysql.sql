-- Prevent inbound enquiries from becoming marketing subscribers without consent.
ALTER TABLE `contacts` MODIFY `optedIn` BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE `contacts` SET `optedIn` = FALSE WHERE `source` = 'WHATSAPP_INBOUND';
