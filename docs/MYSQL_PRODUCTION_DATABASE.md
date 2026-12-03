# MySQL/MariaDB production database release

ZKWAConnect keeps these two Prisma models structurally identical:

- `prisma/schema.prisma` — PostgreSQL development/staging
- `prisma/schema.mysql.prisma` — GoDaddy/cPanel MySQL or MariaDB production

`npm run db:validate:schemas` fails in CI if models, fields, relations, indexes, or native lengths drift.

## What schema synchronization does and does not do

`npm run db:migrate:mysql` safely adds the tables, columns and indexes required by the MySQL schema. It does not use `--accept-data-loss`, does not seed accounts, and does not remove existing customer records.

It **does not copy PostgreSQL development data into production MySQL**. Production tenant, message, payment and WABA data must stay in its production database. If data must be migrated for an initial launch, take an approved, encrypted, one-time migration plan with backups, field mapping, dry-run counts, foreign-key validation and owner approval. Never point a local development environment at the live customer database just to copy data.

## GoDaddy/cPanel deployment procedure

1. In phpMyAdmin, export a complete backup of the live database. Confirm it can be downloaded and restored in a non-production database.
2. On the production Node.js host, set `DATABASE_URL` to the live MySQL/MariaDB database using protected environment variables. Do not commit it in `.env`.
3. Upload the release, install dependencies, then run:

   ```bash
   npm run db:check:mysql
   npm run db:migrate:mysql
   npm run db:check:mysql
   ```

4. Restart the Node.js application.
5. Sign in as Super Admin and open `/admin/database`. Every field should be green.
6. Test: admin login, client login, Google login, a WABA status view, and a read-only customer record before accepting production traffic.

## Current release fields checked

| Release | MySQL fields/table |
| --- | --- |
| Business App Coexistence | `onboardings.coexistenceStatus`, `coexistenceCheckedAt`, `coexistenceSyncStatus` |
| Session management | `sessions.lastSeenAt` |
| Public API idempotency | `api_idempotency_keys` |

## Rollback

Do not manually drop production columns to roll back application code. Restore from the verified phpMyAdmin backup only when a release owner approves it and the rollback plan has been tested. The application deploy should be rolled back first.
