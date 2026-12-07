CREATE TABLE "agency_report_schedules" (
  "id" TEXT NOT NULL,
  "partnerId" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "format" TEXT NOT NULL DEFAULT 'PDF',
  "frequency" TEXT NOT NULL,
  "hourUtc" INTEGER NOT NULL DEFAULT 9,
  "dayOfWeek" INTEGER,
  "dayOfMonth" INTEGER,
  "clientId" TEXT,
  "platform" TEXT NOT NULL DEFAULT 'ALL',
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "nextRunAt" TIMESTAMP(3) NOT NULL,
  "lastRunAt" TIMESTAMP(3),
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "agency_report_schedules_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "agency_report_schedules_status_nextRunAt_idx" ON "agency_report_schedules"("status", "nextRunAt");
CREATE INDEX "agency_report_schedules_partnerId_createdAt_idx" ON "agency_report_schedules"("partnerId", "createdAt");
ALTER TABLE "agency_report_schedules" ADD CONSTRAINT "agency_report_schedules_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "partners"("id") ON DELETE CASCADE ON UPDATE CASCADE;
