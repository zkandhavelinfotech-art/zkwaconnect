-- CreateTable
CREATE TABLE "inbound_message_receipts" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "externalMessageId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PROCESSING',
    "error" TEXT,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inbound_message_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "inbound_message_receipts_status_createdAt_idx" ON "inbound_message_receipts"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "inbound_message_receipts_organizationId_externalMessageId_key" ON "inbound_message_receipts"("organizationId", "externalMessageId");

-- AddForeignKey
ALTER TABLE "inbound_message_receipts" ADD CONSTRAINT "inbound_message_receipts_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
