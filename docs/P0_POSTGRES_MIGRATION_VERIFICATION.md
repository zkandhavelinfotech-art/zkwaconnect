# P0 PostgreSQL migration verification

Date: 2026-12-23

## Result

Verified the PostgreSQL migration history against the local disposable PostgreSQL 18.6 service. The existing development database `zkwaconnect_dev` was not targeted. Two temporary databases were created from `template0` for clean-install and baseline-upgrade checks, avoiding the workstation’s customized `template1` migration history.

### Clean install and baseline upgrade

- Applied all 15 migrations to a clean database and ran `migrate deploy` again to confirm idempotence.
- Created a second database from `prisma/baselines/202612170001_schema.prisma`, marked the baseline applied, and deployed the remaining migrations.
- Ran `scripts/db-regression-smoke.ts` on both databases. Session loading, duplicate webhook receipt idempotency, concurrent campaign claims, mocked send recording, and fixture cleanup passed.
- `migrate status` reported the schema up to date for both databases.
- Schema diff against `prisma/schema.prisma` returned `-- This is an empty migration.` for both databases.

## Drift fixed

The first schema diff identified that PostgreSQL migration `202612170004_automation_executions` created five fields as unbounded `TEXT`, while the current Prisma schema declares `VARCHAR(191)`, `VARCHAR(32)`, and `VARCHAR(24)` limits. Added migration `202612230001_align_automation_execution_column_types`. It checks values before narrowing and raises an error instead of truncating overlength data. MySQL already had the expected lengths; a matching MySQL no-op migration keeps both histories aligned.

## Limitations

This is local disposable-database evidence, not a staging or production database test. It does not verify production PostgreSQL version, privileges, backup/restore, or host settings. Both disposable databases were dropped after checks.

## Existing development database

The existing `zkwaconnect_dev` database was checked read-only. Its schema diff against the current Prisma schema is empty, but `migrate status` reports the legacy history row `20260830114439_zkwaconnect_v405` (not present in this checkout) and the new `202612230001_align_automation_execution_column_types` migration as unapplied. No migration history was changed on this database. Reconcile/adopt that history separately after a verified backup and review, as described in `prisma/migrations/README.md`.
