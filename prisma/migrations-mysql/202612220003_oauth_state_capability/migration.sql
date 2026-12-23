SET @zkwa_oauth_purpose_exists = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'oauth_states' AND column_name = 'authorizationPurpose'
);
SET @zkwa_oauth_purpose_ddl = IF(@zkwa_oauth_purpose_exists = 0,
  'ALTER TABLE `oauth_states` ADD COLUMN `authorizationPurpose` VARCHAR(40) NOT NULL DEFAULT ''WHATSAPP''', 'SELECT 1');
PREPARE zkwa_oauth_purpose_stmt FROM @zkwa_oauth_purpose_ddl;
EXECUTE zkwa_oauth_purpose_stmt;
DEALLOCATE PREPARE zkwa_oauth_purpose_stmt;
