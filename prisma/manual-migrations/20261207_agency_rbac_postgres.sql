ALTER TABLE "partner_members"
  ADD COLUMN "clientScope" JSONB,
  ADD COLUMN "accountScope" JSONB,
  ADD COLUMN "permissions" JSONB,
  ADD COLUMN "alertPreferences" JSONB;

CREATE TABLE "partner_invitations" (
  "id" TEXT NOT NULL,
  "partnerId" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "permissions" JSONB,
  "tokenHash" TEXT NOT NULL,
  "clientScope" JSONB,
  "accountScope" JSONB,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "acceptedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "partner_invitations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "partner_invitations_tokenHash_key" ON "partner_invitations"("tokenHash");
CREATE INDEX "partner_invitations_partnerId_email_idx" ON "partner_invitations"("partnerId", "email");
ALTER TABLE "partner_invitations" ADD CONSTRAINT "partner_invitations_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "partners"("id") ON DELETE CASCADE ON UPDATE CASCADE;
