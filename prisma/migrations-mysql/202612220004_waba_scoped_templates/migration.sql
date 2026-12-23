SET @zkwa_template_new_index_exists = (
  SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema = DATABASE() AND table_name = 'templates' AND index_name = 'templates_organizationId_wabaId_name_language_key'
);
SET @zkwa_template_add_ddl = IF(@zkwa_template_new_index_exists = 0,
  'ALTER TABLE `templates` ADD UNIQUE INDEX `templates_organizationId_wabaId_name_language_key` (`organizationId`, `wabaId`, `name`, `language`)', 'SELECT 1');
PREPARE zkwa_template_add_stmt FROM @zkwa_template_add_ddl;
EXECUTE zkwa_template_add_stmt;
DEALLOCATE PREPARE zkwa_template_add_stmt;

-- MySQL 5.7 may bind templates_organizationId_fkey to the old unique index.
-- Create the replacement first so InnoDB can keep the FK supported while the
-- old organizationId-leading index is removed.
SET @zkwa_template_old_index_exists = (
  SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema = DATABASE() AND table_name = 'templates' AND index_name = 'templates_organizationId_name_language_key'
);
SET @zkwa_template_drop_ddl = IF(@zkwa_template_old_index_exists > 0,
  'ALTER TABLE `templates` DROP INDEX `templates_organizationId_name_language_key`', 'SELECT 1');
PREPARE zkwa_template_drop_stmt FROM @zkwa_template_drop_ddl;
EXECUTE zkwa_template_drop_stmt;
DEALLOCATE PREPARE zkwa_template_drop_stmt;
