DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'i'
      AND c.relname = 'contact_consents_organizationId_contactId_purpose_capturedAt_id'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'i'
      AND c.relname = 'contact_consents_organizationId_contactId_purpose_capturedA_idx'
  ) THEN
    ALTER INDEX "contact_consents_organizationId_contactId_purpose_capturedAt_id"
      RENAME TO "contact_consents_organizationId_contactId_purpose_capturedA_idx";
  END IF;
END $$;
