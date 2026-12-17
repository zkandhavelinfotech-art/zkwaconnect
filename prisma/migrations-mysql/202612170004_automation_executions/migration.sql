CREATE TABLE `automation_executions` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `workflowId` VARCHAR(191) NOT NULL,
    `conversationId` VARCHAR(191) NOT NULL,
    `triggerType` VARCHAR(32) NOT NULL,
    `status` VARCHAR(24) NOT NULL DEFAULT 'RUNNING',
    `error` TEXT NULL,
    `startedAt` TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `finishedAt` TIMESTAMP(3) NULL,
    `durationMs` INTEGER NULL,
    INDEX `automation_executions_organizationId_startedAt_idx` (`organizationId`, `startedAt`),
    INDEX `automation_executions_workflowId_startedAt_idx` (`workflowId`, `startedAt`),
    INDEX `automation_executions_conversationId_startedAt_idx` (`conversationId`, `startedAt`),
    PRIMARY KEY (`id`),
    CONSTRAINT `automation_executions_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `organizations` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT `automation_executions_workflowId_fkey` FOREIGN KEY (`workflowId`) REFERENCES `workflows` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT `automation_executions_conversationId_fkey` FOREIGN KEY (`conversationId`) REFERENCES `conversations` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
