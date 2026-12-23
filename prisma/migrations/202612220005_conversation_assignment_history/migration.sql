CREATE TABLE "conversation_assignments" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "fromUserId" TEXT,
  "toUserId" TEXT,
  "changedByUserId" TEXT,
  "reason" VARCHAR(40) NOT NULL DEFAULT 'MANUAL',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "conversation_assignments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "conversation_assignments_organizationId_conversationId_createdAt_idx"
  ON "conversation_assignments"("organizationId", "conversationId", "createdAt");
CREATE INDEX "conversation_assignments_organizationId_toUserId_createdAt_idx"
  ON "conversation_assignments"("organizationId", "toUserId", "createdAt");

ALTER TABLE "conversation_assignments"
  ADD CONSTRAINT "conversation_assignments_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "conversation_assignments"
  ADD CONSTRAINT "conversation_assignments_conversationId_fkey"
  FOREIGN KEY ("conversationId") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
