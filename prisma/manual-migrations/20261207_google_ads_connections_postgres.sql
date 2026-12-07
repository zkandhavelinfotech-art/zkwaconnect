CREATE TABLE "google_ads_connections" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "googleEmail" TEXT,
  "refreshTokenEncrypted" TEXT NOT NULL,
  "customerIds" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'CONNECTED',
  "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "google_ads_connections_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "google_ads_connections_organizationId_key" ON "google_ads_connections"("organizationId");
ALTER TABLE "google_ads_connections" ADD CONSTRAINT "google_ads_connections_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
