-- Fail safely if legacy values cannot fit the schema's declared limits.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "automation_executions"
    WHERE char_length("organizationId") > 191
       OR char_length("workflowId") > 191
       OR char_length("conversationId") > 191
       OR char_length("triggerType") > 32
       OR char_length("status") > 24
  ) THEN
    RAISE EXCEPTION 'automation_executions contains values too long for the current schema; review and reconcile those rows before applying this migration';
  END IF;
END $$;

ALTER TABLE "automation_executions" DROP CONSTRAINT "automation_executions_conversationId_fkey";
ALTER TABLE "automation_executions" DROP CONSTRAINT "automation_executions_organizationId_fkey";
ALTER TABLE "automation_executions" DROP CONSTRAINT "automation_executions_workflowId_fkey";

ALTER TABLE "automation_executions"
  ALTER COLUMN "organizationId" TYPE VARCHAR(191),
  ALTER COLUMN "workflowId" TYPE VARCHAR(191),
  ALTER COLUMN "conversationId" TYPE VARCHAR(191),
  ALTER COLUMN "triggerType" TYPE VARCHAR(32),
  ALTER COLUMN "status" TYPE VARCHAR(24);

ALTER TABLE "automation_executions"
  ADD CONSTRAINT "automation_executions_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "automation_executions_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "workflows"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "automation_executions_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
