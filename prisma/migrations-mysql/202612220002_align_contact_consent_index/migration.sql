SET @zkwa_old_index_exists = (
  SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema = DATABASE() AND table_name = 'contact_consents'
    AND index_name = 'contact_consents_organizationId_contactId_purpose_capturedAt_id'
);
SET @zkwa_target_index_exists = (
  SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema = DATABASE() AND table_name = 'contact_consents'
    AND index_name = 'contact_consents_organizationId_contactId_purpose_capturedAt_idx'
);
SET @zkwa_index_rename = IF(@zkwa_old_index_exists > 0 AND @zkwa_target_index_exists = 0,
  'ALTER TABLE `contact_consents` RENAME INDEX `contact_consents_organizationId_contactId_purpose_capturedAt_id` TO `contact_consents_organizationId_contactId_purpose_capturedAt_idx`',
  'SELECT 1');
PREPARE zkwa_index_stmt FROM @zkwa_index_rename;
EXECUTE zkwa_index_stmt;
DEALLOCATE PREPARE zkwa_index_stmt;
