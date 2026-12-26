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

## Existing development database reconciliation (2026-12-26)

- Created a PostgreSQL 18.6 custom-format backup of local `zkwaconnect_dev` before changes and restored it to an isolated `template0` database.
- Confirmed the restored database had an empty diff against `prisma/schema.prisma`; the `automation_executions` columns already matched their declared lengths, and the pre-migration data passed the pending migration's length guards.
- Rehearsed removing the one successful legacy history row `20260830114439_zkwaconnect_v405` (the migration file is not in this checkout), then deployed `202612230001_align_automation_execution_column_types`. The restored database reported all 15 checked-in migrations applied, had an empty schema diff, and passed `scripts/db-regression-smoke.ts`.
- Applied the same history-only cleanup and migration to local `zkwaconnect_dev`. No application tables or tenant rows were deleted or rewritten by the history cleanup. The pre-change backup remains in the Windows temp directory for recovery.
- Final verification: `npm run db:status` reports the database up to date; `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` returns an empty migration; `npm run test:db:smoke` passes.

This adoption applies only to the local development database. It is not authorization or evidence to modify the live MySQL database.
