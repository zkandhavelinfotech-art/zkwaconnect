DROP INDEX IF EXISTS "templates_organizationId_name_language_key";
CREATE UNIQUE INDEX IF NOT EXISTS "templates_organizationId_wabaId_name_language_key"
  ON "templates"("organizationId", "wabaId", "name", "language");
