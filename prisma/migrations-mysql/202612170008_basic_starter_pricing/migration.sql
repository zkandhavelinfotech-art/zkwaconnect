SET @max_workflows_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'plans' AND COLUMN_NAME = 'maxWorkflows');
SET @max_workflows_ddl = IF(@max_workflows_exists = 0, 'ALTER TABLE `plans` ADD COLUMN `maxWorkflows` INTEGER NULL', 'SELECT 1');
PREPARE add_max_workflows FROM @max_workflows_ddl; EXECUTE add_max_workflows; DEALLOCATE PREPARE add_max_workflows;
