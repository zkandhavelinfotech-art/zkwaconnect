CREATE TABLE "automation_executions" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organizationId" TEXT NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "workflowId" TEXT NOT NULL REFERENCES "workflows"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "conversationId" TEXT NOT NULL REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "triggerType" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'RUNNING',
  "error" TEXT,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMP(3),
  "durationMs" INTEGER
);
CREATE INDEX "automation_executions_organizationId_startedAt_idx" ON "automation_executions"("organizationId", "startedAt");
CREATE INDEX "automation_executions_workflowId_startedAt_idx" ON "automation_executions"("workflowId", "startedAt");
CREATE INDEX "automation_executions_conversationId_startedAt_idx" ON "automation_executions"("conversationId", "startedAt");
