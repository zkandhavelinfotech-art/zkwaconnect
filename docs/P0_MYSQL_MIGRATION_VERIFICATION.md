# P0 MySQL migration verification

Date: 2026-12-23

## Result

Verified the checked-in MySQL migration history on the local disposable MySQL server (`5.7.24`). The app database `zkwaconnect_db` was not targeted. Two temporary databases were created for the run and dropped after verification.

### Clean install

- Applied all 15 migrations from the configured MySQL migration history, including the provider no-op corresponding to the PostgreSQL automation column alignment.
- Ran `migrate deploy` a second time; Prisma reported no pending migrations.
- Ran `scripts/db-regression-smoke.ts`; session loading, duplicate webhook receipt idempotency, concurrent campaign claims, and mocked send recording passed.
- `migrate status` reported the schema up to date.
- Confirmed all 15 recorded migration checksums matched `prisma/migrations-mysql` and no smoke fixture remained.

### Upgrade from the previous baseline

- Created a database from `prisma/baselines/202612170001_schema.mysql.prisma`.
- Marked `202612170001_baseline` as applied, then deployed the remaining migrations.
- Ran the same database regression smoke checks and verified `migrate status` was up to date.
- Confirmed all 15 recorded migration checksums matched `prisma/migrations-mysql` and no smoke fixture remained.

### Schema comparison

`prisma migrate diff --from-config-datasource --to-schema prisma/schema.mysql.prisma --script` returned `-- This is an empty migration.` on both clean-install and upgrade databases.

## Limitations

This validates the repository’s MySQL migration path against the workstation’s MySQL 5.7.24 service. It is not a staging or production database test, and does not verify the deployed host’s MySQL/MariaDB version, privileges, backup/restore, or connection settings. The CI workflow separately targets MySQL 8.0; production rollout still needs a backup and a staging run on the production-compatible server version.
