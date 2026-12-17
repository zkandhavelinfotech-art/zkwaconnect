# Database migration workflow

ZKWAConnect keeps separate Prisma migration histories for PostgreSQL and MySQL/MariaDB. The baseline in each provider directory represents the complete schema checked in with this release.

## New local or hosted database

1. Set `DATABASE_URL` to an empty database for the target provider. Prisma loads `.env` by default; to target another env file, set `DOTENV_CONFIG_PATH` explicitly.
2. Run `npm run db:deploy` to apply the checked-in migration history.
3. Run `npm run db:status` to confirm there are no pending migrations.

The repository CI workflow runs this clean install against disposable PostgreSQL and MySQL services and runs deploy a second time to verify the applied history is stable.

Run `npm run test:unit`, `npm run test:release-safety`, and `npm run db:validate:schemas` before opening a database-related change.

## Existing database

Do not run the baseline against an existing schema: it creates tables. Before adopting Prisma Migrate, take a backup and compare the database with its release baseline using `prisma migrate diff --from-config-datasource --to-schema prisma/baselines/202612170001_schema.prisma --script` (use `schema.mysql.prisma` for MySQL). Review the full diff and reconcile missing or extra objects with explicit, provider-specific SQL. The repository patches include known missing agency fields; they are not a substitute for checking the rest of the schema.

Only after the existing database matches the baseline should an operator mark the baseline applied with `prisma migrate resolve --applied 202612170001_baseline` using the matching schema/provider. Then run `npm run db:deploy` to apply later migrations, including inbound-message receipts, the optional Google Ads manager account column, automation execution history, workspace regional preferences, agency budget/client/account limits, integration sync timestamps, safe-retry metadata, and per-plan chatbot limits. Basic is ₹999/month with a two-chatbot limit; Starter is ₹1,499/month with Meta Ads access. The separate Twilio plan remains hidden until a super admin enables it. Verify with `npm run db:status`. Never mark the baseline applied based only on table names or a successful login.

For future schema changes, update both Prisma schemas, validate parity, generate a migration for each provider from its current migration history, review the SQL for data-loss operations, and commit both histories together. Apply to staging and verify an upgrade before production. Do not use `db push` as the production release process.
